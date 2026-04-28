import { Client } from 'pg';
import * as bcrypt from 'bcryptjs';

const config = {
  host: 'localhost',
  port: 5432,
  user: 'postgres',
  password: '301004',
  database: 'repository'
};

async function restoreUsers() {
  const client = new Client(config);
  
  try {
    await client.connect();
    console.log('Connected to database');

    const hashedPassword = await bcrypt.hash('SuperAdmin!2026', 10);

    // 1. Ensure columns exist and fill NULL values
    // We already know columns exist from previous schema check, but they have NULLs.
    
    // Fill NULL passwords, names, and units
    await client.query(`
      UPDATE users 
      SET 
        password = COALESCE(password, $1),
        name = COALESCE(name, 'User'),
        unit = COALESCE(unit, 'sdm')
      WHERE password IS NULL OR name IS NULL OR unit IS NULL
    `, [hashedPassword]);

    console.log('Database data restored (filled NULL values)');

  } catch (err) {
    console.error('Error restoring users:', err);
  } finally {
    await client.end();
  }
}

restoreUsers();
