import { createConnection } from 'typeorm';

(async () => {
    console.log("Re-structuring folder hierarchy with correct owners...");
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

        // 1. Get Users
        const wadekEmail = 'wadek@example.com';
        const kaprodiEmail = 'kaprodi.fik@iku.ac.id';

        const wadekRes = await conn.query("SELECT id FROM users WHERE email = $1", [wadekEmail]);
        const kaprodiRes = await conn.query("SELECT id FROM users WHERE email = $1", [kaprodiEmail]);

        if (!wadekRes.length || !kaprodiRes.length) {
            console.error("Users not found. Wadek or Kaprodi missing.");
            await conn.close();
            return;
        }

        const wadekId = wadekRes[0].id;
        const kaprodiId = kaprodiRes[0].id;

        // 2. Fix Root "IKU" (Owned by Wadek)
        const rootIKU = await conn.query("SELECT id FROM folders WHERE name = 'IKU' LIMIT 1");
        let rootId;
        if (!rootIKU.length) {
            const res = await conn.query(
                "INSERT INTO folders (id, name, owner_id, unit, created_at, updated_at) VALUES (gen_random_uuid(), 'IKU', $1, 'wd1', NOW(), NOW()) RETURNING id",
                [wadekId]
            );
            rootId = res[0].id;
            console.log("Root 'IKU' created (Owner: Wadek).");
        } else {
            rootId = rootIKU[0].id;
            await conn.query("UPDATE folders SET owner_id = $1, unit = 'wd1' WHERE id = $2", [wadekId, rootId]);
            console.log("Root 'IKU' owner updated to Wadek.");
        }

        // 3. Grant Permission to Kaprodi on Root "IKU"
        const existingPerm = await conn.query("SELECT id FROM folder_permissions WHERE folder_id = $1 AND user_id = $2", [rootId, kaprodiId]);
        if (!existingPerm.length) {
            await conn.query(
                "INSERT INTO folder_permissions (id, folder_id, user_id, can_read, can_create, can_update, can_delete, can_download, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, true, true, true, true, true, NOW(), NOW())",
                [rootId, kaprodiId]
            );
            console.log("Permission granted to Kaprodi on Root 'IKU'.");
        }

        // 4. Set Child "Indikator Kinerja Utama 2" (Owned by Kaprodi, Parent: IKU)
        const iku2 = await conn.query("SELECT id FROM folders WHERE name = 'Indikator Kinerja Utama 2' LIMIT 1");
        let iku2Id;
        if (iku2.length) {
            iku2Id = iku2[0].id;
            await conn.query("UPDATE folders SET parent_id = $1, owner_id = $2 WHERE id = $3", [rootId, kaprodiId, iku2Id]);
            console.log("IKU 2 updated: Parent=IKU, Owner=Kaprodi.");
        } else {
            const res = await conn.query(
                "INSERT INTO folders (id, name, parent_id, owner_id, unit, created_at, updated_at) VALUES (gen_random_uuid(), 'Indikator Kinerja Utama 2', $1, $2, 'kaprodi', NOW(), NOW()) RETURNING id",
                [rootId, kaprodiId]
            );
            iku2Id = res[0].id;
            console.log("IKU 2 created (Child of IKU, Owner: Kaprodi).");
        }

        // 5. Set Grandchild "Menghabiskan paling tidak 20 sks..." (Owned by Kaprodi, Parent: IKU 2)
        const childName = 'Menghabiskan paling tidak 20 sks diluar kampus';
        const grandchild = await conn.query("SELECT id FROM folders WHERE name = $1 LIMIT 1", [childName]);
        if (grandchild.length) {
            const gid = grandchild[0].id;
            await conn.query("UPDATE folders SET parent_id = $1, owner_id = $2 WHERE id = $3", [iku2Id, kaprodiId, gid]);
            console.log("Grandchild updated: Parent=IKU 2, Owner=Kaprodi.");
        } else {
            await conn.query(
                "INSERT INTO folders (id, name, parent_id, owner_id, unit, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, 'kaprodi', NOW(), NOW())",
                [childName, iku2Id, kaprodiId]
            );
            console.log("Grandchild created (Child of IKU 2, Owner: Kaprodi).");
        }

        console.log("Structure restoration finished successfully!");

    } catch (error) {
        console.error("Operation failed:", error);
    } finally {
        if (conn) await conn.close();
    }
})();
