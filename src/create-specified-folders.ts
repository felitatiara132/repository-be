import { createConnection, IsNull } from 'typeorm';

(async () => {
    console.log("Starting specified folder creation...");
    let conn;
    try {
        conn = await createConnection({
            type: 'postgres',
            host: 'localhost',
            port: 5432,
            username: 'postgres',
            password: '301004',
            database: 'repository',
            entities: [__dirname + '/src/entities/*.entity.ts'],
            synchronize: false,
        });

        // 1. Get User (Kaprodi)
        const email = 'kaprodi.fik@iku.ac.id';
        const users = await conn.query("SELECT id FROM users WHERE email = $1", [email]);
        if (!users.length) {
            console.error("User 'kaprodi.fik@iku.ac.id' not found in database.");
            await conn.close();
            return;
        }
        const userId = users[0].id;

        // 2. Create Parent Folder: "Indikator Kinerja Utama 2"
        const parentName = 'Indikator Kinerja Utama 2';
        const existingParent = await conn.query("SELECT id FROM folders WHERE name = $1 AND owner_id = $2", [parentName, userId]);
        let parentId;
        if (existingParent.length) {
            parentId = existingParent[0].id;
            console.log(`Parent folder '${parentName}' already exists.`);
        } else {
            const res = await conn.query(
                "INSERT INTO folders (id, name, owner_id, unit, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, NOW(), NOW()) RETURNING id",
                [parentName, userId, 'kaprodi']
            );
            parentId = res[0].id;
            console.log(`Parent folder '${parentName}' created.`);
        }

        // 3. Create Child Folder: "Menghabiskan paling tidak 20 sks diluar kampus"
        const childName = 'Menghabiskan paling tidak 20 sks diluar kampus';
        const existingChild = await conn.query("SELECT id FROM folders WHERE name = $1 AND parent_id = $2", [childName, parentId]);
        let childId;
        if (existingChild.length) {
            childId = existingChild[0].id;
            console.log(`Child folder '${childName}' already exists.`);
        } else {
            const res = await conn.query(
                "INSERT INTO folders (id, name, parent_id, owner_id, unit, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, $4, NOW(), NOW()) RETURNING id",
                [childName, parentId, userId, 'kaprodi']
            );
            childId = res[0].id;
            console.log(`Child folder '${childName}' created.`);
        }

        // 4. Ensure Permissions (Owner Bypass is in service, but good for DB records)
        const foldersToCheck = [parentId, childId];
        for (const fid of foldersToCheck) {
            const perm = await conn.query("SELECT id FROM folder_permissions WHERE folder_id = $1 AND user_id = $2", [fid, userId]);
            if (!perm.length) {
                await conn.query(
                    "INSERT INTO folder_permissions (id, folder_id, user_id, can_read, can_create, can_update, can_delete, can_download, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, true, true, true, true, true, NOW(), NOW())",
                    [fid, userId]
                );
            }
        }

        console.log("Specified folders created successfully!");
    } catch (error) {
        console.error("Operation failed:", error);
    } finally {
        if (conn) await conn.close();
    }
})();
