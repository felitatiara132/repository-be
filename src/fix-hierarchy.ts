import { createConnection } from 'typeorm';

(async () => {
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

        // 1. Find root IKU folder
        const rootIKU = await conn.query("SELECT id, name FROM folders WHERE name ILIKE 'IKU' AND parent_id IS NULL LIMIT 1");
        let rootId;
        if (!rootIKU.length) {
            console.log("Root 'IKU' folder not found. Creating it...");
            const res = await conn.query("INSERT INTO folders (id, name, unit, created_at, updated_at) VALUES (gen_random_uuid(), 'IKU', 'general', NOW(), NOW()) RETURNING id");
            rootId = res[0].id;
        } else {
            rootId = rootIKU[0].id;
            console.log(`Found Root 'IKU' folder with ID: ${rootId}`);
        }

        // 2. Find "Indikator Kinerja Utama 2" (created by previous script)
        const iku2 = await conn.query("SELECT id FROM folders WHERE name = 'Indikator Kinerja Utama 2' LIMIT 1");
        if (iku2.length) {
            const iku2Id = iku2[0].id;
            console.log(`Updating 'Indikator Kinerja Utama 2' (ID: ${iku2Id}) to be child of 'IKU' (ID: ${rootId})`);
            await conn.query("UPDATE folders SET parent_id = $1 WHERE id = $2", [rootId, iku2Id]);
            console.log("Hierarchy updated successfully.");
        } else {
            console.log("'Indikator Kinerja Utama 2' not found. Please run the previous script first.");
        }

    } catch (error) {
        console.error("Operation failed:", error);
    } finally {
        if (conn) await conn.close();
    }
})();
