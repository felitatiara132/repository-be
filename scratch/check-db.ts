import { Client } from 'pg';

const config = {
  host: 'localhost',
  port: 5432,
  user: 'postgres',
  password: '301004',
  database: 'repository'
};

async function checkUsers() {
  const client = new Client(config);
  
  try {
    await client.connect();
    console.log('Connected to database');

    const users = await client.query('SELECT * FROM users');
    console.log(`Found ${users.rows.length} users:`);
    console.table(users.rows.map(u => ({
      email: u.email,
      name: u.name,
      has_password: !!u.password,
      role_id: u.role_id,
      unit: u.unit
    })));

    const roles = await client.query('SELECT * FROM roles');
    console.log(`Found ${roles.rows.length} roles:`);
    console.table(roles.rows);

  } catch (err) {
    console.error('Error checking users:', err);
  } finally {
    await client.end();
  }
}

checkUsers();
