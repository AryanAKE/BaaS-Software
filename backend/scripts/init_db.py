"""
Initialize PostgreSQL database for BaaS Platform
"""
import psycopg

def init_postgres():
    conn = psycopg.connect("host=127.0.0.1 port=5433 user=postgres dbname=postgres", autocommit=True)
    cur = conn.cursor()
    cur.execute("SELECT 1 FROM pg_database WHERE datname = 'baas_platform_db'")
    if not cur.fetchone():
        cur.execute("CREATE DATABASE baas_platform_db;")
        print("Database 'baas_platform_db' created successfully.")
    else:
        print("Database 'baas_platform_db' already exists.")
    conn.close()

if __name__ == "__main__":
    init_postgres()
