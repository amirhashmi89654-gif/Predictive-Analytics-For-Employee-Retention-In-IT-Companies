from flask import Flask, jsonify, request, render_template
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash
from flask_jwt_extended import JWTManager, create_access_token, jwt_required, get_jwt_identity, get_jwt
import mysql.connector
import os
import datetime
import math

# --- Config from env ---
DB_HOST = os.getenv('DB_HOST', 'localhost')
DB_PORT = int(os.getenv('DB_PORT', 3306))
DB_NAME = os.getenv('DB_NAME', 'employee_retention')
DB_USER = os.getenv('DB_USER', 'root')
DB_PASS = os.getenv('DB_PASS', '')
JWT_SECRET = os.getenv('JWT_SECRET', 'change_this_secret_in_prod')

def get_db_connection():
    return mysql.connector.connect(
        host=DB_HOST, port=DB_PORT, user=DB_USER, password=DB_PASS, database=DB_NAME, autocommit=True
    )

app = Flask(__name__, static_folder='static', template_folder='templates')
CORS(app)
app.config['JWT_SECRET_KEY'] = JWT_SECRET
app.config['JWT_ACCESS_TOKEN_EXPIRES'] = datetime.timedelta(hours=8)
jwt = JWTManager(app)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/login.html')
def login_page():
    return render_template('login.html')

@app.route('/admin')
def admin_page():
    return render_template('admin.html')

@app.route('/analytics')
def analytics_page():
    return render_template('analytics.html')

# Authentication
@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json(force=True)
    username = data.get('username','').strip()
    password = data.get('password','')
    if not username or not password:
        return jsonify({'msg':'username and password required'}), 400
    conn = get_db_connection()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT id,username,password_hash,role FROM users WHERE username=%s", (username,))
    row = cur.fetchone()
    cur.close(); conn.close()
    if not row or not check_password_hash(row['password_hash'], password):
        return jsonify({'msg':'invalid credentials'}), 401
    additional_claims = {"role": row['role']}
    access_token = create_access_token(identity=row['id'], additional_claims=additional_claims)
    return jsonify({"access_token": access_token, "role": row['role'], "username": row['username']}), 200

@app.route('/api/auth/register', methods=['POST'])
@jwt_required()
def register():
    claims = get_jwt()
    if claims.get('role') != 'admin':
        return jsonify({'msg':'admin only'}), 403
    data = request.get_json(force=True)
    username = data.get('username','').strip()
    password = data.get('password','')
    role = data.get('role','user')
    if not username or not password:
        return jsonify({'msg':'username/password required'}), 400
    pwd_hash = generate_password_hash(password)
    conn = get_db_connection()
    cur = conn.cursor()
    try:
        cur.execute("INSERT INTO users (username, password_hash, role) VALUES (%s,%s,%s)", (username, pwd_hash, role))
    except mysql.connector.errors.IntegrityError:
        return jsonify({'msg':'username exists'}), 400
    cur.close(); conn.close()
    return jsonify({'msg':'created'}), 201

# Employee endpoints
@app.route('/api/employees', methods=['GET'])
def list_employees():
    conn = get_db_connection()
    cur = conn.cursor(dictionary=True)
    cur.execute('SELECT id, name, role, department, DATE_FORMAT(joined, "%Y-%m-%d") as joined, rating FROM employees ORDER BY id')
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return jsonify(rows), 200

@app.route('/api/employees/<int:emp_id>', methods=['GET'])
def get_employee(emp_id):
    conn = get_db_connection()
    cur = conn.cursor(dictionary=True)
    cur.execute('SELECT id, name, role, department, DATE_FORMAT(joined, "%Y-%m-%d") as joined, rating FROM employees WHERE id=%s', (emp_id,))
    row = cur.fetchone()
    cur.close(); conn.close()
    if row:
        return jsonify(row), 200
    return jsonify({'error':'not found'}), 404

@app.route('/api/employees', methods=['POST'])
@jwt_required(optional=True)
def create_employee():
    data = request.get_json(force=True)
    name = data.get('name')
    role = data.get('role')
    department = data.get('department', 'General')
    joined = data.get('joined')
    rating = int(data.get('rating', 3))
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute('INSERT INTO employees (name, role, department, joined, rating) VALUES (%s,%s,%s,%s,%s)',
                   (name, role, department, joined, rating))
    emp_id = cur.lastrowid
    cur.close(); conn.close()
    return jsonify({'id': emp_id}), 201

@app.route('/api/employees/<int:emp_id>', methods=['PUT'])
@jwt_required(optional=True)
def update_employee(emp_id):
    data = request.get_json(force=True)
    name = data.get('name'); role = data.get('role'); department = data.get('department'); joined = data.get('joined')
    rating = int(data.get('rating', 3))
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute('UPDATE employees SET name=%s, role=%s, department=%s, joined=%s, rating=%s WHERE id=%s',
                   (name, role, department, joined, rating, emp_id))
    cur.close(); conn.close()
    return jsonify({'status':'ok'}), 200

@app.route('/api/employees/<int:emp_id>', methods=['DELETE'])
@jwt_required(optional=True)
def delete_employee(emp_id):
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute('DELETE FROM employees WHERE id=%s', (emp_id,))
    cur.close(); conn.close()
    return jsonify({'status':'deleted'}), 200

@app.route('/api/admin/stats', methods=['GET'])
@jwt_required()
def admin_stats():
    claims = get_jwt()
    if claims.get('role') != 'admin':
        return jsonify({'msg':'admin only'}), 403
    conn = get_db_connection()
    cur = conn.cursor(dictionary=True)
    cur.execute("SELECT department, COUNT(*) as cnt, AVG(rating) as avg_rating FROM employees GROUP BY department")
    by_dept = cur.fetchall()
    cur.execute("SELECT COUNT(*) AS total, SUM(rating <= 2) AS at_risk FROM employees")
    totals = cur.fetchone()
    cur.close(); conn.close()
    return jsonify({'by_department': by_dept, 'totals': totals}), 200

def sigmoid(x):
    return 1 / (1 + math.exp(-x))

@app.route('/api/predict', methods=['POST'])
def predict_turnover():
    data = request.get_json(force=True)
    rating = float(data.get('rating', 3))
    tenure_months = float(data.get('tenure_months', data.get('tenure_months', 24)))
    last_promotion_years = float(data.get('last_promotion_years', 2.0))
    is_critical = int(bool(int(data.get('is_critical', 0)))) if data.get('is_critical') is not None else 0

    w0 = -1.2
    w1 = 0.6
    w2 = 0.4
    w3 = 0.08
    w4 = 0.5
    years = tenure_months / 12.0
    x = w0 + w1*(3.0 - rating) + w2*last_promotion_years + w3*(years - 2.0) + w4*(1 - is_critical)
    prob = sigmoid(x)
    label = "High" if prob > 0.65 else ("Medium" if prob > 0.4 else "Low")
    return jsonify({'probability': round(prob, 4), 'label': label}), 200

@app.route('/health')
def health():
    return jsonify({'status':'ok'}), 200

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)
