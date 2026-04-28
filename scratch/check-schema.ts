import { Client } from 'pg';

const config = {
  host: 'localhost',
  port: 5432,
  user: 'postgres',
  password: '301004',
  database: 'repository'
};

async function checkSchema() {
  const client = new Client(config);
  
  try {
    await client.connect();
    console.log('Connected to database');

    const schema = await client.query(`
      SELECT column_name, data_type, is_nullable 
      FROM information_schema.columns 
      WHERE table_name = 'users'
    `);
    console.log('Users table schema:');
    console.table(schema.rows);

    const rows = await client.query('SELECT * FROM users');
    console.log('All Users raw data:');
    console.table(rows.rows);

  } catch (err) {
    console.error('Error checking schema:', err);
  } finally {
    await client.end();
  }
}

checkSchema();
