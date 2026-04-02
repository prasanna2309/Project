/**
 * Logs page functionality for student registration system
 */

document.addEventListener('DOMContentLoaded', function() {
    // Check if we're on the logs page
    const logsTableBody = document.getElementById('logs-table-body');
    
    if (logsTableBody) {
        // Initialize logs loading
        loadAttendanceLogs();
        
        // Update attendance summary
        updateAttendanceSummary();
    }
});

/**
 * Load attendance logs from the server and populate the table
 */
async function loadAttendanceLogs() {
    const logsTableBody = document.getElementById('logs-table-body');
    const logsLoadingIndicator = document.getElementById('logs-loading');
    
    try {
        // Show loading indicator
        if (logsLoadingIndicator) {
            logsLoadingIndicator.style.display = 'block';
        }
        
        // Get filter values
        const dateRange = document.getElementById('dateRange').value;
        const studentName = document.getElementById('studentFilter').value;
        const admissionNo = document.getElementById('admissionFilter').value;
        const status = document.getElementById('statusFilter').value;
        
        // Build query parameters
        const params = new URLSearchParams();
        if (dateRange) {
            const [start, end] = dateRange.split(' - ');
            params.append('start_date', moment(start, 'MM/DD/YYYY').format('YYYY-MM-DD'));
            params.append('end_date', moment(end, 'MM/DD/YYYY').format('YYYY-MM-DD'));
        }
        if (studentName) params.append('student_name', studentName);
        if (admissionNo) params.append('admission_no', admissionNo);
        if (status) params.append('status', status);
        
        // Fetch logs from the server
        const response = await fetch(`/api/attendance_logs?${params.toString()}`);
        
        if (!response.ok) {
            throw new Error(`HTTP error! Status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.success && logsTableBody) {
            const logs = data.logs;
            
            if (logs.length === 0) {
                // No logs found
                logsTableBody.innerHTML = `
                    <tr>
                        <td colspan="8" class="text-center">
                            <div class="alert alert-info mb-0">
                                No attendance records found
                            </div>
                        </td>
                    </tr>
                `;
            } else {
                // Clear previous content
                logsTableBody.innerHTML = '';
                
                // Sort logs by date (newest first) and then by admission number
                logs.sort((a, b) => {
                    // First by date (descending)
                    const dateA = new Date(a.date);
                    const dateB = new Date(b.date);
                    
                    if (dateB - dateA !== 0) return dateB - dateA;
                    
                    // Then by entry time (descending)
                    const timeA = a.entry_time || '';
                    const timeB = b.entry_time || '';
                    
                    if (timeB.localeCompare(timeA) !== 0) return timeB.localeCompare(timeA);
                    
                    // Finally by admission number
                    return a.admission_no.localeCompare(b.admission_no);
                });
                
                // Add each log to the table
                logs.forEach(log => {
                    // Create a new row
                    const row = document.createElement('tr');
                    
                    // Determine status badge
                    let statusBadge = '';
                    let actionButton = '';

                    if (log.exit_time && log.exit_time.trim()) {
                        // Completed attendance (both entry and exit)
                        statusBadge = '<span class="badge bg-success">Completed</span>';
                    } else {
                        // Only entry recorded
                        statusBadge = '<span class="badge bg-primary">In Library</span>';
                        actionButton = `<button class="btn btn-sm btn-warning mark-complete" data-admission="${log.admission_no}" data-date="${log.date}" data-entry="${log.entry_time}">Mark Complete</button>`;
                    }
                    
                    // Format date for display
                    const formattedDate = formatDate(log.date);
                    
                    // Set row content
                    row.innerHTML = `
                        <td>${log.admission_no}</td>
                        <td>${log.register_no || '-'}</td>
                        <td>${log.name}</td>
                        <td>${formattedDate}</td>
                        <td>${formatTime(log.entry_time) || '-'}</td>
                        <td>${formatTime(log.exit_time) || '-'}</td>
                        <td>${statusBadge}</td>
                        <td>${actionButton}</td>
                    `;
                    
                    // Add the row to the table
                    logsTableBody.appendChild(row);
                });

                // Bind manual completion button clicks for in-library records
                document.querySelectorAll('.mark-complete').forEach(button => {
                    button.addEventListener('click', async () => {
                        const admission_no = button.dataset.admission;
                        const date = button.dataset.date;
                        const entry_time = button.dataset.entry;

                        const confirmResult = confirm('Mark this student as completed (exit) manually?');
                        if (!confirmResult) return;

                        try {
                            const result = await fetch('/api/attendance_logs/manual_complete', {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json'
                                },
                                body: JSON.stringify({ admission_no, date, entry_time })
                            });
                            const data = await result.json();

                            if (data.success) {
                                alert('Log marked completed successfully');
                                loadAttendanceLogs();
                                updateAttendanceSummary();
                            } else {
                                alert('Error: ' + data.message);
                            }
                        } catch (err) {
                            console.error(err);
                            alert('Error marking complete');
                        }
                    });
                });
            }
        } else if (logsTableBody) {
            // Server returned success=false
            logsTableBody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center">
                        <div class="alert alert-danger mb-0">
                            Error loading attendance records
                        </div>
                    </td>
                </tr>
            `;
        }
    } catch (error) {
        console.error('Error loading logs:', error);
        
        if (logsTableBody) {
            logsTableBody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center">
                        <div class="alert alert-danger mb-0">
                            Error loading attendance records: ${error.message}
                        </div>
                    </td>
                </tr>
            `;
        }
    } finally {
        // Hide loading indicator
        if (logsLoadingIndicator) {
            logsLoadingIndicator.style.display = 'none';
        }
    }
}

/**
 * Update attendance summary cards
 */
async function updateAttendanceSummary() {
    try {
        const response = await fetch('/api/attendance_logs');
        const data = await response.json();
        
        if (data.success) {
            const logs = data.logs;
            const currentDate = new Date().toISOString().split('T')[0];
            
            // Count today's attendance
            const todayEntries = logs.filter(log => log.date === currentDate);
            document.getElementById('today-count').textContent = todayEntries.length;
            
            // Count complete records (with exit time)
            const completeRecords = logs.filter(log => log.exit_time && log.exit_time.trim() !== '');
            document.getElementById('complete-count').textContent = completeRecords.length;
            
            // Count in-progress records (today's entries without exit time)
            const inProgressRecords = todayEntries.filter(log => !log.exit_time || log.exit_time.trim() === '');
            document.getElementById('progress-count').textContent = inProgressRecords.length;
        } else {
            document.getElementById('today-count').textContent = 'Error';
            document.getElementById('complete-count').textContent = 'Error';
            document.getElementById('progress-count').textContent = 'Error';
        }
    } catch (error) {
        console.error('Error updating summary:', error);
        document.getElementById('today-count').textContent = 'Error';
        document.getElementById('complete-count').textContent = 'Error';
        document.getElementById('progress-count').textContent = 'Error';
    }
}

/**
 * Format date for display
 */
function formatDate(dateString) {
    if (!dateString) return '-';
    
    try {
        const [year, month, day] = dateString.split('-');
        return `${day}/${month}/${year}`;
    } catch (e) {
        return dateString;
    }
}

/**
 * Format time for display
 */
function formatTime(timeString) {
    if (!timeString) return '';
    
    try {
        // If the time is in HH:MM:SS format, convert to HH:MM AM/PM
        if (timeString.includes(':')) {
            const [hours, minutes, seconds] = timeString.split(':');
            const hour = parseInt(hours, 10);
            const ampm = hour >= 12 ? 'PM' : 'AM';
            const hour12 = hour % 12 || 12;
            
            return `${hour12}:${minutes} ${ampm}`;
        }
        
        return timeString;
    } catch (e) {
        return timeString;
    }
}
