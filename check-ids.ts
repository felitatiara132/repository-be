import { createConnection } from 'typeorm';

(async () => {
    try {
        const connection = await createConnection();
        
        console.log('--- ROLES ---');
        const roles = await connection.query('SELECT id, name FROM roles');
        console.log(JSON.stringify(roles, null, 2));
        
        console.log('--- FOLDERS ---');
        const folders = await connection.query("SELECT id, name FROM folders WHERE name = 'indikator kinerja kegiatan'");
        console.log(JSON.stringify(folders, null, 2));
        
        await connection.close();
    } catch (error) {
        console.error('Error:', error);
    }
})();
