import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export const query = (text: string, params?: any[]) => pool.query(text, params);

export async function initDB() {
  const schema = `
    CREATE TABLE IF NOT EXISTS families (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      settings JSONB DEFAULT '{"parentPin": "1234"}'
    );

    CREATE TABLE IF NOT EXISTS family_members (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      family_id UUID REFERENCES families(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      photo_url TEXT,
      birthday TEXT,
      UNIQUE(family_id, name)
    );

    CREATE TABLE IF NOT EXISTS chores (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      family_id UUID REFERENCES families(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      completed BOOLEAN DEFAULT FALSE,
      assignee_id TEXT,
      due_date TIMESTAMPTZ,
      category TEXT
    );

    CREATE TABLE IF NOT EXISTS groceries (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      family_id UUID REFERENCES families(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      bought BOOLEAN DEFAULT FALSE,
      date TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS meals (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      family_id UUID REFERENCES families(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      data JSONB NOT NULL
    );

    CREATE TABLE IF NOT EXISTS budget (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      family_id UUID REFERENCES families(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      amount DECIMAL(12, 2) NOT NULL,
      category TEXT,
      date TIMESTAMPTZ DEFAULT NOW(),
      member_id TEXT
    );

    CREATE TABLE IF NOT EXISTS documents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      family_id UUID REFERENCES families(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      url TEXT NOT NULL,
      size INTEGER NOT NULL,
      date TIMESTAMPTZ DEFAULT NOW()
    );
  `;

  try {
    await query(schema);
    
    // Migrations for existing tables
    await query(`ALTER TABLE family_members ADD COLUMN IF NOT EXISTS birthday TEXT;`);
    await query(`ALTER TABLE family_members ADD COLUMN IF NOT EXISTS photo_url TEXT;`);
    
    console.log('Database schema initialized');
  } catch (err) {
    console.error('Error initializing database schema:', err);
    throw err;
  }
}

export default pool;
