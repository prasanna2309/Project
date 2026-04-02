import os
import logging
import pandas as pd
import cv2
import numpy as np
from flask import Flask, render_template, request, jsonify, session, redirect, url_for, flash, send_file
from openpyxl import load_workbook, Workbook
from datetime import datetime
import time
import json
from werkzeug.utils import secure_filename
import io
from functools import wraps
import hashlib

# Configure logging
logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

app = Flask(__name__)
app.secret_key = os.environ.get("SESSION_SECRET", "default_secret_key_for_development")

# Admin credentials file path
ADMIN_CREDENTIALS_FILE = 'data/admin_credentials.json'

def load_admin_credentials():
    try:
        with open(ADMIN_CREDENTIALS_FILE, 'r') as f:
            return json.load(f)
    except FileNotFoundError:
        # Create default credentials if file doesn't exist
        default_credentials = {
            "username": "admin",
            "password_hash": hashlib.sha256("admin123".encode()).hexdigest()
        }
        os.makedirs('data', exist_ok=True)
        with open(ADMIN_CREDENTIALS_FILE, 'w') as f:
            json.dump(default_credentials, f)
        return default_credentials

def verify_password(password, password_hash):
    return hashlib.sha256(password.encode()).hexdigest() == password_hash

# Login required decorator
def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'is_admin' not in session or not session['is_admin']:
            return redirect(url_for('login'))
        return f(*args, **kwargs)
    return decorated_function

# Ensure data directory exists
os.makedirs('data', exist_ok=True)

# Initialize Excel files if they don't exist
def initialize_excel_files():
    # Initialize students data file
    if not os.path.exists('data/students.xlsx'):
        df = pd.DataFrame(columns=['admission_no', 'register_no', 'name'])
        df.to_excel('data/students.xlsx', index=False)
        logger.info("Created students.xlsx file")
    
    # Initialize attendance logs file
    if not os.path.exists('data/attendance_logs.xlsx'):
        df = pd.DataFrame(columns=['admission_no', 'register_no', 'name', 'date', 'entry_time', 'exit_time', 'status'])
        df.to_excel('data/attendance_logs.xlsx', index=False)
        logger.info("Created attendance_logs.xlsx file")

initialize_excel_files()

@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        username = request.form.get('username')
        password = request.form.get('password')
        
        credentials = load_admin_credentials()
        
        if username == credentials['username'] and verify_password(password, credentials['password_hash']):
            session['is_admin'] = True
            flash('Successfully logged in as admin', 'success')
            return redirect(url_for('index'))
        else:
            flash('Invalid credentials', 'error')
            return render_template('login.html', error='Invalid credentials')
    
    return render_template('login.html')

@app.route('/logout')
def logout():
    session.clear()  # Clear all session data
    flash('Successfully logged out', 'success')
    return redirect(url_for('index'))

@app.route('/')
def index():
    return render_template('index.html', is_admin=session.get('is_admin', False))

@app.route('/upload')
@admin_required
def upload_page():
    return render_template('upload.html')

@app.route('/view_logs')
@admin_required
def view_logs_page():
    return render_template('view_logs.html')

@app.route('/add_student')
@admin_required
def add_student_page():
    return render_template('add_student.html')

@app.route('/manage_students')
@admin_required
def manage_students_page():
    return render_template('manage_students.html')

@app.route('/manage_logs')
@admin_required
def manage_logs_page():
    return render_template('manage_logs.html')

@app.route('/change_password')
@admin_required
def change_password_page():
    return render_template('change_password.html')

@app.route('/sir')
def sir_page():
    return render_template('sir.html')

@app.route('/api/change_password', methods=['POST'])
@admin_required
def change_password():
    try:
        data = request.get_json()
        current_password = data.get('current_password')
        new_password = data.get('new_password')
        
        if not current_password or not new_password:
            return jsonify({'success': False, 'message': 'Current password and new password are required'})
        
        credentials = load_admin_credentials()
        
        # Verify current password
        if not verify_password(current_password, credentials['password_hash']):
            return jsonify({'success': False, 'message': 'Current password is incorrect'})
        
        # Update password
        credentials['password_hash'] = hashlib.sha256(new_password.encode()).hexdigest()
        
        with open(ADMIN_CREDENTIALS_FILE, 'w') as f:
            json.dump(credentials, f)
        
        return jsonify({'success': True, 'message': 'Password changed successfully'})
        
    except Exception as e:
        logger.exception("Error changing password")
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/scan_barcode', methods=['POST'])
def scan_barcode():
    try:
        # Import pyzbar here (lazy import) so the app can start even if
        # the zbar native library/DLLs are not present on the system.
        try:
            from pyzbar.pyzbar import decode
        except Exception as e:
            logger.exception("pyzbar import failed")
            return jsonify({'success': False, 'message': 'Barcode scanning library not available (pyzbar/zbar missing). Install ZBar and pyzbar.'})
        # Check if image file is included in the request
        if 'image' not in request.files:
            return jsonify({'success': False, 'message': 'No image file in request'})
        
        # Get the image file
        image_file = request.files['image']
        
        # Read the image file
        image_bytes = image_file.read()
        
        # Convert to numpy array for OpenCV
        nparr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        
        # Scan for barcodes
        barcodes = decode(img)
        
        if not barcodes:
            return jsonify({'success': False, 'message': 'No barcode found'})
        
        # Process the first barcode found
        barcode_data = barcodes[0].data.decode('utf-8')
        logger.debug(f"Scanned barcode: {barcode_data}")
        
        # Get student data from Excel
        student_data = get_student_by_admission_no(barcode_data)
        
        if student_data is None:
            logger.warning(f"Student with admission number {barcode_data} not found")
            return jsonify({
                'success': False, 
                'barcode': barcode_data,
                'message': f'Student with admission number {barcode_data} not found'
            })
        
        # Record attendance
        attendance_result = record_attendance(barcode_data, student_data['name'])
        
        response = {
            'success': True,
            'barcode': barcode_data,
            'student': student_data,
            'attendance': attendance_result
        }
        return jsonify(response)
        
    except Exception as e:
        logger.exception("Error processing scan")
        return jsonify({'success': False, 'message': f'Error: {str(e)}'})

@app.route('/api/scan_barcode_text', methods=['POST'])
def scan_barcode_text():
    """Accept barcode value as text (e.g. from USB barcode scanner)."""
    try:
        data = request.get_json()
        if not data or 'barcode' not in data:
            return jsonify({'success': False, 'message': 'No barcode in request'}), 400
        barcode_data = (data.get('barcode') or '').strip()
        if not barcode_data:
            return jsonify({'success': False, 'message': 'Barcode is empty'}), 400
        logger.debug(f"Scanned barcode (text): {barcode_data}")
        student_data = get_student_by_admission_no(barcode_data)
        if student_data is None:
            logger.warning(f"Student with admission number {barcode_data} not found")
            return jsonify({
                'success': False,
                'barcode': barcode_data,
                'message': f'Student with admission number {barcode_data} not found'
            }), 404
        attendance_result = record_attendance(barcode_data, student_data['name'])
        response = {
            'success': True,
            'barcode': barcode_data,
            'student': student_data,
            'attendance': attendance_result
        }
        return jsonify(response), 200
    except Exception as e:
        logger.exception("Error processing barcode text")
        return jsonify({'success': False, 'message': 'An error occurred while processing the barcode'}), 500

def get_student_by_admission_no(admission_no):
    try:
        # Load student data from Excel
        students_df = pd.read_excel('data/students.xlsx')
        
        # Find the student by admission number
        student = students_df[students_df['admission_no'] == admission_no]
        
        if student.empty:
            logger.warning(f"Student with admission number {admission_no} not found")
            return None
        
        # Convert to dictionary
        student_data = student.iloc[0].to_dict()
        return student_data
        
    except Exception as e:
        logger.exception("Error retrieving student data")
        return None

def record_attendance(admission_no, name):
    try:
        # Load student data to get register number
        students_df = pd.read_excel('data/students.xlsx')
        student = students_df[students_df['admission_no'] == admission_no]
        register_no = ""
        
        if not student.empty:
            register_no = student.iloc[0]['register_no']
        
        # Use the utils function to record attendance
        from utils import record_student_attendance
        return record_student_attendance(admission_no, register_no, name)
            
    except Exception as e:
        logger.exception("Error recording attendance")
        return {'event': 'error', 'message': str(e)}

@app.route('/api/students', methods=['GET'])
@admin_required
def get_students():
    try:
        # Load student data from Excel
        students_df = pd.read_excel('data/students.xlsx')
        
        # Convert to list of dictionaries
        students = students_df.to_dict('records')
        return jsonify({'success': True, 'students': students})
        
    except Exception as e:
        logger.exception("Error retrieving students")
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/students/<admission_no>', methods=['PUT'])
@admin_required
def update_student(admission_no):
    try:
        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'message': 'No data provided'})

        # Load current students data
        students_df = pd.read_excel('data/students.xlsx')
        
        # Find the student
        student_index = students_df[students_df['admission_no'] == admission_no].index
        if student_index.empty:
            return jsonify({'success': False, 'message': f'Student with admission number {admission_no} not found'})
        
        # Update student data
        for key, value in data.items():
            if key in students_df.columns:
                students_df.loc[student_index[0], key] = value
        
        # Save updated data
        students_df.to_excel('data/students.xlsx', index=False)
        
        return jsonify({'success': True, 'message': 'Student updated successfully'})
        
    except Exception as e:
        logger.exception("Error updating student")
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/students/<admission_no>', methods=['DELETE'])
@admin_required
def delete_student(admission_no):
    try:
        # Load current students data
        students_df = pd.read_excel('data/students.xlsx')
        
        # Find and remove the student
        student_index = students_df[students_df['admission_no'] == admission_no].index
        if student_index.empty:
            return jsonify({'success': False, 'message': f'Student with admission number {admission_no} not found'})
        
        students_df = students_df.drop(student_index)
        
        # Save updated data
        students_df.to_excel('data/students.xlsx', index=False)
        
        return jsonify({'success': True, 'message': 'Student deleted successfully'})
        
    except Exception as e:
        logger.exception("Error deleting student")
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/attendance_logs', methods=['GET'])
@admin_required
def get_attendance_logs():
    try:
        # Get filter parameters
        start_date = request.args.get('start_date')
        end_date = request.args.get('end_date')
        student_name = request.args.get('student_name')
        admission_no = request.args.get('admission_no')
        status = request.args.get('status')
        
        # Load attendance logs from Excel
        logs_df = pd.read_excel('data/attendance_logs.xlsx')
        
        # Apply filters
        if start_date and end_date:
            logs_df['date'] = pd.to_datetime(logs_df['date'])
            mask = (logs_df['date'] >= start_date) & (logs_df['date'] <= end_date)
            logs_df = logs_df[mask]
        
        if student_name:
            logs_df = logs_df[logs_df['name'].str.contains(student_name, case=False, na=False)]
        
        if admission_no:
            logs_df = logs_df[logs_df['admission_no'].str.contains(admission_no, case=False, na=False)]
        
        if status:
            if status == 'Completed':
                logs_df = logs_df[logs_df['exit_time'].notna() & (logs_df['exit_time'] != '')]
            elif status == 'In Library' or status == 'Working in Lab':
                logs_df = logs_df[logs_df['exit_time'].isna() | (logs_df['exit_time'] == '')]
        
        # Ensure datatypes are JSON serializable
        logs_df = logs_df.fillna('')  # Replace NaN with empty string
        
        # Convert date columns to string format if present
        if 'date' in logs_df.columns:
            logs_df['date'] = logs_df['date'].astype(str)
        
        # Convert to list of dictionaries
        logs = []
        for _, row in logs_df.iterrows():
            log_entry = {}
            for col in logs_df.columns:
                # Ensure all values are properly serializable
                val = row[col]
                if pd.isna(val):
                    log_entry[col] = ''
                elif isinstance(val, (int, float)):
                    log_entry[col] = val
                else:
                    log_entry[col] = str(val)
            logs.append(log_entry)
        
        return jsonify({'success': True, 'logs': logs})
        
    except Exception as e:
        logger.exception(f"Error retrieving attendance logs: {str(e)}")
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/attendance_logs/manual_complete', methods=['POST'])
@admin_required
def manual_complete_log():
    try:
        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'message': 'No data provided'})

        admission_no = data.get('admission_no')
        date_val = data.get('date')
        entry_time = data.get('entry_time')

        if not admission_no or not date_val or not entry_time:
            return jsonify({'success': False, 'message': 'Missing required fields'})

        logs_df = pd.read_excel('data/attendance_logs.xlsx')

        # Find the matching row with empty exit_time
        condition = (
            (logs_df['admission_no'] == admission_no) &
            (logs_df['date'].astype(str) == str(date_val)) &
            (logs_df['entry_time'].astype(str) == str(entry_time)) &
            ((logs_df['exit_time'].isna()) | (logs_df['exit_time'] == ''))
        )

        if not condition.any():
            return jsonify({'success': False, 'message': 'Matching in-library record not found'})

        idx = logs_df[condition].index[0]
        now_time = datetime.now().strftime('%H:%M:%S')
        logs_df.loc[idx, 'exit_time'] = now_time
        logs_df.loc[idx, 'status'] = 'Completed'
        logs_df.to_excel('data/attendance_logs.xlsx', index=False)

        return jsonify({'success': True, 'message': 'Student marked as completed', 'exit_time': now_time})

    except Exception as e:
        logger.exception('Error marking record as completed')
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/upload_students', methods=['POST'])
@admin_required
def upload_students():
    try:
        if 'file' not in request.files:
            return jsonify({'success': False, 'message': 'No file part'})
            
        file = request.files['file']
        
        if file.filename == '':
            return jsonify({'success': False, 'message': 'No selected file'})
            
        if file and file.filename.endswith('.xlsx'):
            # Save the uploaded file temporarily
            file_stream = io.BytesIO()
            file.save(file_stream)
            file_stream.seek(0)
            
            # Load the Excel file
            new_students_df = pd.read_excel(file_stream)
            
            # Validate the required columns
            required_columns = ['admission_no', 'register_no', 'name']
            missing_columns = [col for col in required_columns if col not in new_students_df.columns]
            
            if missing_columns:
                return jsonify({
                    'success': False, 
                    'message': f"Missing required columns: {', '.join(missing_columns)}"
                })
                
            # Save the new students data
            new_students_df.to_excel('data/students.xlsx', index=False)
            
            return jsonify({'success': True, 'message': 'Student data uploaded successfully'})
        else:
            return jsonify({'success': False, 'message': 'Please upload an Excel (.xlsx) file'})
            
    except Exception as e:
        logger.exception("Error uploading students")
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/download_students_template', methods=['GET'])
@admin_required
def download_students_template():
    try:
        # Create a template Excel file
        df = pd.DataFrame(columns=['admission_no', 'register_no', 'name'])
        
        # Add a sample row
        df = df._append({
            'admission_no': '12345',
            'register_no': 'REG123456',
            'name': 'Sample Student'
        }, ignore_index=True)
        
        # Save to a buffer
        output = io.BytesIO()
        df.to_excel(output, index=False)
        output.seek(0)
        
        # Return the file for download
        return send_file(
            output,
            as_attachment=True,
            download_name='students_template.xlsx',
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        
    except Exception as e:
        logger.exception("Error generating template")
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/download_logs', methods=['GET'])
@admin_required
def download_logs():
    try:
        # Always send current logs file content, then clear it if requested
        delete_after = request.args.get('delete_after', 'false').lower() in ('1', 'true', 'yes')

        # Read file into memory
        with open('data/attendance_logs.xlsx', 'rb') as f:
            data = f.read()

        output = io.BytesIO(data)
        output.seek(0)

        response = send_file(
            output,
            as_attachment=True,
            download_name='attendance_logs.xlsx',
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )

        if delete_after:
            # Reset attendance logs sheet to empty template
            empty_df = pd.DataFrame(columns=['admission_no', 'register_no', 'name', 'date', 'entry_time', 'exit_time', 'status'])
            empty_df.to_excel('data/attendance_logs.xlsx', index=False)

        return response
        
    except Exception as e:
        logger.exception("Error downloading logs")
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/add_student', methods=['POST'])
@admin_required
def add_student():
    try:
        # Get student data from request (support both form data and JSON)
        if request.is_json:
            data = request.get_json()
            admission_no = data.get('admission_no')
            register_no = data.get('register_no', '')
            name = data.get('name')
        else:
            admission_no = request.form.get('admission_no')
            register_no = request.form.get('register_no', '')
            name = request.form.get('name')
        
        # Validate required fields
        if not admission_no or not name:
            return jsonify({'success': False, 'message': 'Admission number and name are required'})
        
        # Check if admission number already exists
        students_df = pd.read_excel('data/students.xlsx')
        existing_student = students_df[students_df['admission_no'] == admission_no]
        
        if not existing_student.empty:
            return jsonify({'success': False, 'message': f'Student with admission number {admission_no} already exists'})
        
        # Add new student
        new_student = {
            'admission_no': admission_no,
            'register_no': register_no if register_no else '',
            'name': name
        }
        
        students_df = students_df._append(new_student, ignore_index=True)
        students_df.to_excel('data/students.xlsx', index=False)
        
        # Log the successful addition
        logger.info(f"Added new student: {admission_no} - {name}")
        
        return jsonify({'success': True, 'message': 'Student added successfully'})
        
    except Exception as e:
        logger.exception("Error adding student")
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/attendance_logs/batch_delete', methods=['POST'])
@admin_required
def batch_delete_logs():
    try:
        data = request.get_json()
        if not data or 'logs' not in data:
            return jsonify({'success': False, 'message': 'No logs provided'})
        
        # Load current logs
        logs_df = pd.read_excel('data/attendance_logs.xlsx')
        
        # Convert date column to string for comparison
        logs_df['date'] = logs_df['date'].astype(str)
        
        # Counter for deleted logs
        deleted_count = 0
        
        # Create a copy of the dataframe to store rows to keep
        new_logs_df = pd.DataFrame(columns=logs_df.columns)
        
        # Iterate through each row and keep those that don't match any log to delete
        for _, row in logs_df.iterrows():
            should_keep = True
            for log in data['logs']:
                if (row['date'] == log['date'] and 
                    row['admission_no'] == log['admission_no'] and 
                    row['entry_time'] == log['entry_time']):
                    should_keep = False
                    deleted_count += 1
                    break
            if should_keep:
                new_logs_df = pd.concat([new_logs_df, pd.DataFrame([row])], ignore_index=True)
        
        # Save updated logs
        new_logs_df.to_excel('data/attendance_logs.xlsx', index=False)
        
        return jsonify({'success': True, 'message': f'Successfully deleted {deleted_count} logs'})
        
    except Exception as e:
        logger.exception("Error deleting logs")
        return jsonify({'success': False, 'message': str(e)})

@app.route('/api/attendance_logs/export', methods=['GET'])
@admin_required
def export_logs():
    try:
        # Get filter parameters
        start_date = request.args.get('start_date')
        end_date = request.args.get('end_date')
        student_name = request.args.get('student_name')
        admission_no = request.args.get('admission_no')
        status = request.args.get('status')
        
        # Load logs
        logs_df = pd.read_excel('data/attendance_logs.xlsx')
        
        # Apply filters
        if start_date and end_date:
            logs_df['date'] = pd.to_datetime(logs_df['date'])
            mask = (logs_df['date'] >= start_date) & (logs_df['date'] <= end_date)
            logs_df = logs_df[mask]
        
        if student_name:
            logs_df = logs_df[logs_df['name'].str.contains(student_name, case=False, na=False)]
        
        if admission_no:
            logs_df = logs_df[logs_df['admission_no'].str.contains(admission_no, case=False, na=False)]
        
        if status:
            if status == 'Completed':
                logs_df = logs_df[logs_df['exit_time'].notna() & (logs_df['exit_time'] != '')]
            elif status == 'Working in Lab':
                logs_df = logs_df[logs_df['exit_time'].isna() | (logs_df['exit_time'] == '')]
        
        # Format date column properly
        if 'date' in logs_df.columns:
            logs_df['date'] = pd.to_datetime(logs_df['date'])
        
        # Create Excel writer with datetime format
        output = io.BytesIO()
        with pd.ExcelWriter(output, engine='openpyxl', datetime_format='DD/MM/YYYY') as writer:
            logs_df.to_excel(writer, index=False)
            
            # Auto-adjust column widths
            worksheet = writer.sheets['Sheet1']
            for idx, col in enumerate(logs_df.columns):
                max_length = max(
                    logs_df[col].astype(str).apply(len).max(),
                    len(str(col))
                )
                worksheet.column_dimensions[chr(65 + idx)].width = max_length + 2
        
        output.seek(0)
        
        # Delete logs after export if requested
        delete_after = request.args.get('delete_after', 'false').lower() in ('1', 'true', 'yes')
        if delete_after:
            empty_df = pd.DataFrame(columns=['admission_no', 'register_no', 'name', 'date', 'entry_time', 'exit_time', 'status'])
            empty_df.to_excel('data/attendance_logs.xlsx', index=False)

        # Generate filename
        filename = f'attendance_logs_{datetime.now().strftime("%Y%m%d_%H%M%S")}.xlsx'
        
        return send_file(
            output,
            as_attachment=True,
            download_name=filename,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        
    except Exception as e:
        logger.exception("Error exporting logs")
        return jsonify({'success': False, 'message': str(e)})
