import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, ILike, In } from 'typeorm';
import { File, Folder, User, SystemSetting, AccessRequest } from '../entities';
import { FoldersService } from '../folders/folders.service';

@Injectable()
export class FilesService {
  constructor(
    @InjectRepository(File)
    private fileRepository: Repository<File>,
    @InjectRepository(Folder)
    private folderRepository: Repository<Folder>,
    @InjectRepository(SystemSetting)
    private settingRepository: Repository<SystemSetting>,
    private foldersService: FoldersService,
  ) { }

  private async verifyOwnershipIfRestricted(file: File, user: User): Promise<void> {
    const fullUser = await this.fileRepository.manager.getRepository(User).findOne({ where: { id: user.id }, relations: ['role'] });
    const roleName = fullUser?.role?.name?.toLowerCase() || '';
    const isDosenOrTendik = roleName.includes('dosen') || roleName.includes('tendik');
    if (isDosenOrTendik && file.owner_id !== user.id) {
      throw new ForbiddenException('Strict Isolation: Anda tidak dapat mengakses file milik pengguna lain di folder ini');
    }
  }

  private async getMaxStoragePerUser(): Promise<number> {
    const setting = await this.settingRepository.findOne({ where: { key: 'max_storage_per_user' } });
    return setting ? parseInt(setting.value, 10) : 104857600; // default 100MB
  }

  private async getUserStorageUsed(userId: string): Promise<number> {
    const result = await this.fileRepository
      .createQueryBuilder('file')
      .innerJoin('file.folder', 'folder')
      .select('SUM(file.size)', 'totalSize')
      .where('folder.owner_id = :userId', { userId })
      .andWhere('file.deleted_at IS NULL')
      .andWhere('folder.deleted_at IS NULL')
      .getRawOne();
    return parseInt(result?.totalSize || '0');
  }

  async create(
    file: Express.Multer.File,
    folderId: string,
    user: User,
  ): Promise<File> {
    const folder = await this.folderRepository.findOne({
      where: { id: folderId },
    });

    if (!folder) {
      throw new NotFoundException('Folder not found');
    }

    // Check permission
    const hasPermission = await this.foldersService.checkPermission(
      user.id,
      user.role_id,
      folderId,
      'create',
    );

    if (!hasPermission) {
      throw new ForbiddenException(
        'You do not have create permission for this folder',
      );
    }

    // Validate per-user storage limit
    const maxStorage = await this.getMaxStoragePerUser();
    const currentUsage = await this.getUserStorageUsed(user.id);
    if (currentUsage + file.size > maxStorage) {
      const maxMB = (maxStorage / (1024 * 1024)).toFixed(0);
      const usedMB = (currentUsage / (1024 * 1024)).toFixed(2);
      throw new ForbiddenException(
        `Storage penuh! Anda sudah menggunakan ${usedMB} MB dari ${maxMB} MB. File ini (${(file.size / (1024 * 1024)).toFixed(2)} MB) melebihi batas storage.`,
      );
    }

    const fileEntity = this.fileRepository.create({
      name: file.originalname,
      path: file.path,
      mime_type: file.mimetype,
      size: file.size,
      folder_id: folderId,
      owner_id: user.id,
      owner: user,
    });

    return this.fileRepository.save(fileEntity);
  }

  async findAll(folderId: string, user: User): Promise<File[]> {
    const folder = await this.folderRepository.findOne({
      where: { id: folderId },
    });

    if (!folder) {
      throw new NotFoundException('Folder not found');
    }

    // Check permission
    const hasPermission = await this.foldersService.checkPermission(
      user.id,
      user.role_id,
      folderId,
      'read',
    );

    if (!hasPermission) {
      throw new ForbiddenException(
        'You do not have read permission for this folder',
      );
    }

    const fullUser = await this.fileRepository.manager.getRepository(User).findOne({ where: { id: user.id }, relations: ['role'] });
    const roleName = fullUser?.role?.name?.toLowerCase() || '';
    const isDosenOrTendik = roleName.includes('dosen') || roleName.includes('tendik');

    const whereCondition: any = { folder_id: folderId };
    if (isDosenOrTendik) {
      whereCondition.owner_id = user.id;
    }

    return this.fileRepository.find({
      where: whereCondition,
      relations: ['owner', 'owner.role'],
      order: { created_at: 'DESC' },
    });
  }

  async findOne(id: string, user: User): Promise<File> {
    const file = await this.fileRepository.findOne({
      where: { id },
      relations: ['folder'],
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    // Check permission on parent folder
    const hasPermission = await this.foldersService.checkPermission(
      user.id,
      user.role_id,
      file.folder_id,
      'read',
    );

    if (!hasPermission) {
      throw new ForbiddenException(
        'You do not have read permission for this file',
      );
    }

    await this.verifyOwnershipIfRestricted(file, user);

    return file;
  }

  async checkPreviewPermission(id: string, user: User): Promise<File> {
    const file = await this.fileRepository.findOne({
      where: { id },
      relations: ['folder'],
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    // Check read permission on parent folder (view-only is enough for preview)
    let hasPermission = await this.foldersService.checkPermission(
      user.id,
      user.role_id,
      file.folder_id,
      'read',
    );

    if (!hasPermission) {
      // Check file-level permission via AccessRequest (can_read is enough)
      const filePerm = await this.fileRepository.manager.findOne(AccessRequest, {
        where: {
          requester: { id: user.id },
          file: { id: file.id },
          status: 'approved',
          can_read: true,
        },
      });
      if (filePerm) {
        hasPermission = true;
      }
    }

    if (!hasPermission) {
      throw new ForbiddenException(
        'You do not have permission to preview this file',
      );
    }

    await this.verifyOwnershipIfRestricted(file, user);

    file.last_accessed_at = new Date();
    await this.fileRepository.save(file);

    return file;
  }

  async checkDownloadPermission(id: string, user: User): Promise<File> {
    const file = await this.fileRepository.findOne({
      where: { id },
      relations: ['folder'],
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    let hasPermission = await this.foldersService.checkPermission(
      user.id,
      user.role_id,
      file.folder_id,
      'download',
    );

    if (!hasPermission) {
      // Check file-level permission via AccessRequest
      const filePerm = await this.fileRepository.manager.findOne(require('../access-requests/access-request.entity').AccessRequest, {
        where: {
          requester: { id: user.id },
          file: { id: file.id },
          status: 'approved',
          can_download: true,
        },
      });
      if (filePerm) {
        hasPermission = true;
      }
    }

    if (!hasPermission) {
      throw new ForbiddenException(
        'You do not have download permission for this file',
      );
    }

    await this.verifyOwnershipIfRestricted(file, user);

    file.last_accessed_at = new Date();
    await this.fileRepository.save(file);

    return file;
  }

  async rename(id: string, name: string, user: User): Promise<File> {
    const file = await this.fileRepository.findOne({
      where: { id },
      relations: ['folder'],
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    // Check update permission on parent folder
    const hasPermission = await this.foldersService.checkPermission(
      user.id,
      user.role_id,
      file.folder_id,
      'update',
    );

    if (!hasPermission) {
      throw new ForbiddenException(
        'You do not have update permission for this file',
      );
    }

    await this.verifyOwnershipIfRestricted(file, user);

    file.name = name;
    return this.fileRepository.save(file);
  }

  async remove(id: string, user: User): Promise<void> {
    const file = await this.fileRepository.findOne({
      where: { id },
      relations: ['folder'],
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    // Check permission
    let hasPermission = await this.foldersService.checkPermission(
      user.id,
      user.role_id,
      file.folder_id,
      'delete',
    );

    if (!hasPermission) {
      // Check file-level permission via AccessRequest
      const filePerm = await this.fileRepository.manager.findOne(require('../access-requests/access-request.entity').AccessRequest, {
        where: {
          requester: { id: user.id },
          file: { id: file.id },
          status: 'approved',
          can_delete: true,
        },
      });
      if (filePerm) {
        hasPermission = true;
      }
    }

    if (!hasPermission) {
      throw new ForbiddenException(
        'You do not have delete permission for this file',
      );
    }

    await this.fileRepository.softRemove(file);
  }

  async findFilesByFolderNameAndUserEmail(folderName: string, email?: string): Promise<File[]> {
    const matchingFolders = await this.folderRepository.find({
      where: { name: ILike(`%${folderName}%`) },
    });
    if (matchingFolders.length === 0) return [];

    const folderIds = matchingFolders.map((f) => f.id);

    if (email) {
      const user = await this.fileRepository.manager.getRepository(User).findOne({
        where: { email },
        relations: ['role'],
      });
      if (user) {
        const accessible: File[] = [];
        for (const folderId of folderIds) {
          const hasPermission = await this.foldersService.checkPermission(
            user.id,
            user.role_id,
            folderId,
            'read',
          );
          if (!hasPermission) continue;
          const files = await this.fileRepository.find({
            where: { folder_id: folderId },
            relations: ['owner', 'owner.role'],
            order: { created_at: 'DESC' },
          });
          const roleName = user.role?.name?.toLowerCase() || '';
          const isRestricted = roleName.includes('dosen') || roleName.includes('tendik');
          const filtered = isRestricted ? files.filter((f) => f.owner_id === user.id) : files;
          accessible.push(...filtered);
        }
        return accessible;
      }
    }

    return this.fileRepository.find({
      where: { folder_id: In(folderIds) },
      relations: ['owner'],
      order: { created_at: 'DESC' },
    });
  }

  /**
   * Pencarian hierarkis:
   * 1. Cari folder parent bernama seperti jenisLabel (misal "Indikator Kinerja Utama")
   * 2. Di dalam folder itu, cari sub-folder yang namanya mengandung kode atau format "kode nama"
   * 3. Kembalikan file dari sub-folder tersebut, difilter berdasarkan hak akses email
   */
  async findFilesByJenisKodeAndEmail(
    jenisLabel: string,  // misal: "Indikator Kinerja Utama"
    kode: string,        // misal: "1.1.1"
    nama: string,        // misal: "Lulusan Tepat Waktu"
    email?: string,
  ): Promise<File[]> {
    // Step 1: Cari folder parent yang namanya cocok dengan jenisLabel
    const parentFolders = await this.folderRepository.find({
      where: [
        { name: ILike(`%${jenisLabel}%`), parent_id: null as any },
        { name: ILike(`%${jenisLabel}%`) },
      ],
    });

    if (parentFolders.length === 0) return [];

    const parentIds = parentFolders.map((f) => f.id);

    // Step 2: Cari sub-folder yang namanya cocok dengan "kode nama" atau mengandung kode
    // Format yang dicari: "1.1.1 Lulusan Tepat Waktu" atau setidaknya mengandung kode "1.1.1"
    const subFolderNamePattern = `${kode}%`; // mulai dari kode
    const subFolders = await this.folderRepository
      .createQueryBuilder('folder')
      .where('folder.parent_id IN (:...parentIds)', { parentIds })
      .andWhere(
        '(folder.name ILIKE :exactPattern OR folder.name ILIKE :kodePattern)',
        {
          exactPattern: `${kode} ${nama}`,
          kodePattern: `${kode}%`,
        },
      )
      .andWhere('folder.deleted_at IS NULL')
      .getMany();

    if (subFolders.length === 0) {
      // Fallback: cari berdasarkan kode saja di semua level
      const fallbackFolders = await this.folderRepository.find({
        where: { name: ILike(`${kode}%`) },
      });
      if (fallbackFolders.length === 0) return [];
      const fallbackIds = fallbackFolders.map((f) => f.id);
      return this._getFilesFromFolderIds(fallbackIds, email);
    }

    const subFolderIds = subFolders.map((f) => f.id);
    return this._getFilesFromFolderIds(subFolderIds, email);
  }

  /**
   * Helper: ambil file dari daftar folder ID, difilter berdasarkan hak akses user (via email)
   */
  private async _getFilesFromFolderIds(folderIds: string[], email?: string): Promise<File[]> {
    if (email) {
      const user = await this.fileRepository.manager.getRepository(User).findOne({
        where: { email },
        relations: ['role'],
      });
      if (user) {
        const accessible: File[] = [];
        for (const folderId of folderIds) {
          const hasPermission = await this.foldersService.checkPermission(
            user.id,
            user.role_id,
            folderId,
            'read',
          );
          if (!hasPermission) continue;
          const files = await this.fileRepository.find({
            where: { folder_id: folderId },
            relations: ['owner', 'owner.role'],
            order: { created_at: 'DESC' },
          });
          const roleName = user.role?.name?.toLowerCase() || '';
          const isRestricted = roleName.includes('dosen') || roleName.includes('tendik');
          const filtered = isRestricted ? files.filter((f) => f.owner_id === user.id) : files;
          accessible.push(...filtered);
        }
        return accessible;
      }
    }

    return this.fileRepository.find({
      where: { folder_id: In(folderIds) },
      relations: ['owner'],
      order: { created_at: 'DESC' },
    });
  }
}
