import { Controller, Get, Query, NotFoundException } from '@nestjs/common';
import { FilesService } from '../files/files.service';
import { FoldersService } from '../folders/folders.service';
import { UsersService } from '../users/users.service';
import { Public } from '../common/decorators/public.decorator';

/** Map singkatan jenis ke label folder lengkap */
const JENIS_LABEL_MAP: Record<string, string> = {
  IKU: 'Indikator Kinerja Utama',
  PK: 'Perjanjian Kerja',
  'indikator kinerja utama': 'Indikator Kinerja Utama',
  'perjanjian kerja': 'Perjanjian Kerja',
};

function resolveJenisLabel(jenis: string): string {
  if (!jenis) return '';
  const key = jenis.trim().toUpperCase();
  return JENIS_LABEL_MAP[key] || JENIS_LABEL_MAP[jenis.trim().toLowerCase()] || jenis.trim();
}

@Controller('integration')
@Public()
export class IntegrationController {
  constructor(
    private readonly filesService: FilesService,
    private readonly foldersService: FoldersService,
    private readonly usersService: UsersService,
  ) { }

  /**
   * GET /api/integration/files/search
   *
   * Mode baru (hierarkis): ?jenis=IKU&kode=1.1.1&nama=Lulusan+Tepat+Waktu&email=xxx
   *   → Cari folder "Indikator Kinerja Utama" → sub-folder "1.1.1 Lulusan Tepat Waktu" → files
   *
   * Mode lama (legacy): ?name=1.1.1&email=xxx
   *   → Cari semua folder yang namanya mengandung "1.1.1" → files
   */
  @Get('files/search')
  async search(
    @Query('jenis') jenis: string,
    @Query('kode') kode: string,
    @Query('nama') nama: string,
    @Query('name') name: string,    // legacy param
    @Query('email') email?: string,
  ) {
    // Mode baru: hierarkis berdasarkan jenis + kode + nama
    if (jenis && kode) {
      const jenisLabel = resolveJenisLabel(jenis);
      const indikatorNama = nama || kode;
      return this.filesService.findFilesByJenisKodeAndEmail(jenisLabel, kode, indikatorNama, email);
    }

    // Mode lama: fallback via name saja
    if (!name) return [];
    return this.filesService.findFilesByFolderNameAndUserEmail(name, email);
  }

  @Get('folders')
  async getFolders(@Query('email') email: string) {
    if (!email) return [];
    const user = await this.usersService.findByEmail(email);
    if (!user) return [];
    return this.foldersService.findAllAccessible(user);
  }

  @Get('files')
  async getFilesByFolder(
    @Query('folderId') folderId: string,
    @Query('email') email: string,
  ) {
    if (!folderId || !email) return [];
    const user = await this.usersService.findByEmail(email);
    if (!user) return [];

    // Check permission
    const hasPermission = await this.foldersService.checkPermission(
      user.id,
      user.role_id,
      folderId,
      'read',
    );
    if (!hasPermission) return [];

    return this.filesService.findAll(folderId, user);
  }
}
