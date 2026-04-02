import os
import logging
import pandas as pd
import cv2
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)

def ensure_excel_files_exist():
    """Make sure the required Excel files exist with proper structure"""
    os.makedirs('data', exist_ok=True)
    
    # Students data file
    if not os.path.exists('data/students.xlsx'):
        df = pd.DataFrame(columns=['admission_no', 'register_no', 'name'])
        df.to_excel('data/students.xlsx', index=False)
        logger.info("Created students.xlsx file")
    
    # Attendance logs file
    if not os.path.exists('data/attendance_logs.xlsx'):
        df = pd.DataFrame(columns=['admission_no', 'register_no', 'name', 'date', 'entry_time', 'exit_time', 'status'])
        df.to_excel('data/attendance_logs.xlsx', index=False)
        logger.info("Created attendance_logs.xlsx file")

def scan_image_for_barcode(image_data):
    """Scan an image for barcode and return the decoded value"""
    try:
        # Lazy-import pyzbar here so the module can be imported even if
        # the native zbar library/DLLs are not installed on the system.
        try:
            from pyzbar.pyzbar import decode
        except Exception:
            logger.exception('pyzbar import failed')
            return None

        # Decode image using pyzbar
        barcodes = decode(image_data)
        
        if not barcodes:
            return None
            
        # Return the first barcode data found
        return barcodes[0].data.decode('utf-8')
        
    except Exception as e:
        logger.exception("Error scanning barcode")
        return None

def get_student_data(admission_no):
    """Get student data from Excel file based on admission number"""
    try:
        students_df = pd.read_excel('data/students.xlsx')
        student = students_df[students_df['admission_no'] == admission_no]
        
        if student.empty:
            return None
            
        return student.iloc[0].to_dict()
        
    except Exception as e:
        logger.exception("Error retrieving student data")
        return None

def record_student_attendance(admission_no, register_no, name):
    """Record student attendance in the attendance logs Excel file"""
    try:
        current_date = datetime.now().strftime("%Y-%m-%d")
        current_time = datetime.now().strftime("%H:%M:%S")
        current_datetime = datetime.now()
        
        logs_df = pd.read_excel('data/attendance_logs.xlsx')
        
        # Get all entries for this student today
        today_entries = logs_df[(logs_df['admission_no'] == admission_no) & 
                               (logs_df['date'] == current_date)]
        
        # Check if there's an incomplete entry (entry without exit)
        incomplete_entries = today_entries[today_entries['exit_time'].isna() | 
                                        (today_entries['exit_time'] == '')]
        
        # Logic for determining what to record
        if incomplete_entries.empty:
            # No incomplete entries - create a new entry record
            new_entry = {
                'admission_no': admission_no,
                'register_no': register_no,
                'name': name,
                'date': current_date,
                'entry_time': current_time,
                'exit_time': '',
                'status': 'In Library'
            }
            logs_df = logs_df._append(new_entry, ignore_index=True)
            logs_df.to_excel('data/attendance_logs.xlsx', index=False)
            
            # Return entry event
            return {'event': 'entry', 'time': current_time}
        else:
            # Check if minimum time has passed since entry
            entry_time = incomplete_entries.iloc[0]['entry_time']
            entry_datetime = datetime.strptime(f"{current_date} {entry_time}", "%Y-%m-%d %H:%M:%S")
            time_diff = (current_datetime - entry_datetime).total_seconds()
            
            if time_diff < 60:  # Less than 1 minute
                remaining_seconds = 60 - time_diff
                return {
                    'event': 'too_soon',
                    'entry': entry_time,
                    'message': f'Please wait {int(remaining_seconds)} seconds before exiting'
                }
            
            # Enough time has passed - record exit time
            idx = incomplete_entries.index[0]
            logs_df.at[idx, 'exit_time'] = current_time
            logs_df.to_excel('data/attendance_logs.xlsx', index=False)
            
            # Return exit event
            return {'event': 'exit', 'time': current_time, 'entry': incomplete_entries.iloc[0]['entry_time']}
        
    except Exception as e:
        logger.exception("Error recording attendance")
        return {'event': 'error', 'message': str(e)}
