import mysql.connector
from werkzeug.security import generate_password_hash
import os

DB_HOST = os.getenv('DB_HOST','localhost')
DB_PORT = int(os.getenv('DB_PORT',3306))
DB_NAME = os.getenv('DB_NAME','employee_retention')
DB_USER = os.getenv('DB_USER','root')
DB_PASS = os.getenv('DB_PASS','')

def get_conn():
    return mysql.connector.connect(host=DB_HOST, port=DB_PORT, user=DB_USER, password=DB_PASS, database=DB_NAME, autocommit=True)

if __name__ == "__main__":
    username = input("Admin username (e.g. admin): ").strip() or "admin"
    pwd = input("Admin password: ").strip()
    pwd_hash = generate_password_hash(pwd)
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("INSERT INTO users (username, password_hash, role) VALUES (%s,%s,'admin')", (username, pwd_hash))
    print("Admin user created.")
    cur.close()
    conn.close()
