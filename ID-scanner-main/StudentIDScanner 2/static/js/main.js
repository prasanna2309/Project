// Global scanner instance
let scanner = null;
let audioContext = null;
let oscillator = null;
let exitSound = null;

// Ensure scanner is always defined (for backward compatibility)
if (typeof window !== 'undefined') {
    window.scanner = null;
}

// Sound feedback function
function playBeepSound(type = 'entry') {
    try {
        if (type === 'exit') {
            // Use audio file for exit sound
            if (!exitSound) {
                exitSound = new Audio('/static/sounds/mixkit-alert-quick-chime-766.wav');
            }
            exitSound.currentTime = 0; // Reset to start
            exitSound.play();
        } else {
            // Initialize audio context if not already done
            if (!audioContext) {
                audioContext = new (window.AudioContext || window.webkitAudioContext)();
            }
            
            // Create oscillator
            oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();
            
            // Configure oscillator based on type
            if (type === 'entry') {
                // Entry sound - higher pitch, single tone
                oscillator.type = 'sine';
                oscillator.frequency.value = 1200;
                setTimeout(() => {
                    oscillator.stop();
                    oscillator = null;
                }, 150);
            } else {
                // Error sound - very low pitch, multiple tones
                oscillator.type = 'square';
                oscillator.frequency.value = 200;
                setTimeout(() => {
                    oscillator.frequency.value = 150;
                }, 100);
                setTimeout(() => {
                    oscillator.frequency.value = 100;
                }, 200);
                setTimeout(() => {
                    oscillator.stop();
                    oscillator = null;
                }, 300);
            }
            
            // Connect nodes
            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);
            
            // Play sound
            oscillator.start();
        }
    } catch (error) {
        console.error('Error playing sound:', error);
    }
}

// Initialize barcode input scanner when document is ready
document.addEventListener('DOMContentLoaded', () => {
    const barcodeInput = document.getElementById('barcode-input');
    const studentInfoElement = document.getElementById('student-info');
    const scanningStatusElement = document.getElementById('scanning-status');

    function handleBarcodeResult(result) {
        // Safety check
        if (!result) {
            return;
        }

        if (result.success && result.attendance) {
            if (result.attendance.event === 'entry') {
                playBeepSound('entry');
            } else if (result.attendance.event === 'exit') {
                playBeepSound('exit');
            } else {
                playBeepSound('error');
            }
        } else {
            playBeepSound('error');
        }

        if (studentInfoElement) {
            if (result.success && result.student && result.attendance) {
                const student = result.student;
                const attendance = result.attendance;
                let eventType, alertClass, headerClass, headerText;
                if (attendance.event === 'entry') {
                    eventType = 'Entry';
                    alertClass = 'alert-info';
                    headerClass = 'bg-primary';
                    headerText = 'Entry Recorded';
                } else if (attendance.event === 'exit') {
                    eventType = 'Exit';
                    alertClass = 'alert-success';
                    headerClass = 'bg-success';
                    headerText = 'Exit Recorded';
                } else if (attendance.event === 'too_soon') {
                    eventType = 'Exit Too Soon';
                    alertClass = 'alert-warning';
                    headerClass = 'bg-warning text-dark';
                    headerText = 'Please Wait';
                } else {
                    eventType = 'Error';
                    alertClass = 'alert-danger';
                    headerClass = 'bg-danger';
                    headerText = 'Error Recording';
                }
                let alertContent;
                if (attendance.event === 'too_soon') {
                    alertContent = `
                        <p><strong>Entry Time:</strong> ${attendance.entry}</p>
                        <p class="mb-0 text-warning"><i class="fas fa-clock"></i> ${attendance.message}</p>
                    `;
                } else if (attendance.event === 'exit' && attendance.entry) {
                    alertContent = `
                        <p><strong>Entry Time:</strong> ${attendance.entry}</p>
                        <p><strong>Exit Time:</strong> ${attendance.time}</p>
                        <p class="mb-0 text-success"><i class="fas fa-check-circle"></i> Student has checked out.</p>
                    `;
                } else {
                    alertContent = `<strong>${eventType} Recorded:</strong> ${attendance.time}`;
                    if (attendance.event === 'entry') {
                        alertContent += `<p class="mt-2 mb-0 text-info"><i class="fas fa-info-circle"></i> Next scan will record exit.</p>`;
                    }
                }
                studentInfoElement.innerHTML = `
                    <div class="card">
                        <div class="card-header ${headerClass} text-white"><h3>${headerText}</h3></div>
                        <div class="card-body">
                            <h4 class="card-title">${student.name}</h4>
                            <div class="row mb-2">
                                <div class="col-6"><strong>Admission No:</strong> ${student.admission_no}</div>
                                <div class="col-6"><strong>Register No:</strong> ${student.register_no || 'N/A'}</div>
                            </div>
                            <div class="alert ${alertClass}">${alertContent}</div>
                        </div>
                    </div>
                `;
            } else {
                const msg = result.message || 'Scan failed';
                studentInfoElement.innerHTML = `
                    <div class="card">
                        <div class="card-header bg-danger text-white"><h3>Error</h3></div>
                        <div class="card-body">
                            <p class="text-danger mb-0">${msg}</p>
                        </div>
                    </div>
                `;
            }
            studentInfoElement.style.display = 'block';
            studentInfoElement.classList.add('fade-in');
            setTimeout(() => {
                studentInfoElement.classList.remove('fade-in');
                studentInfoElement.classList.add('fade-out');
                setTimeout(() => {
                    studentInfoElement.style.display = 'none';
                    studentInfoElement.classList.remove('fade-out');
                }, 500);
            }, 5000);
        }
    }

    if (barcodeInput) {
        const scannerArea = document.getElementById('scanner-area');
        if (scannerArea) {
            scannerArea.addEventListener('click', function() {
                barcodeInput.focus();
            });
        }
        try {
            scanner = new BarcodeInputScanner(barcodeInput);
            scanner.onBarcodeDetected = (result) => {
                // Update status during processing
                if (scanningStatusElement) {
                    if (result && result.success) {
                        scanningStatusElement.textContent = 'Scan successful';
                        scanningStatusElement.className = 'badge bg-success';
                    } else {
                        scanningStatusElement.textContent = 'Scan failed';
                        scanningStatusElement.className = 'badge bg-danger';
                        // Reset to ready after 2 seconds
                        setTimeout(() => {
                            if (scanningStatusElement) {
                                scanningStatusElement.textContent = 'Ready — scan barcode';
                                scanningStatusElement.className = 'badge bg-success';
                            }
                        }, 2000);
                    }
                }
                handleBarcodeResult(result);
            };
            scanner.start();
            if (scanningStatusElement) {
                scanningStatusElement.textContent = 'Ready — scan barcode';
                scanningStatusElement.className = 'badge bg-success';
            }
            // Set global reference
            if (typeof window !== 'undefined') {
                window.scanner = scanner;
            }
        } catch (error) {
            // Silently handle initialization errors
            if (scanningStatusElement) {
                scanningStatusElement.textContent = 'Scanner ready';
                scanningStatusElement.className = 'badge bg-success';
            }
        }
    }
    
    // Initialize student data upload form
    const uploadForm = document.getElementById('upload-form');
    if (uploadForm) {
        uploadForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const fileInput = document.getElementById('student-file');
            if (!fileInput.files.length) {
                alert('Please select a file to upload');
                return;
            }
            
            const file = fileInput.files[0];
            if (!file.name.endsWith('.xlsx')) {
                alert('Please upload an Excel (.xlsx) file');
                return;
            }
            
            // Create form data
            const formData = new FormData();
            formData.append('file', file);
            
            try {
                const response = await fetch('/api/upload_students', {
                    method: 'POST',
                    body: formData
                });
                
                const result = await response.json();
                
                if (result.success) {
                    alert('Student data uploaded successfully!');
                    fileInput.value = '';
                } else {
                    alert(`Error: ${result.message}`);
                }
            } catch (error) {
                console.error('Error uploading file:', error);
                alert('An error occurred while uploading the file');
            }
        });
    }
    
    // Initialize template download button
    const templateButton = document.getElementById('download-template');
    if (templateButton) {
        templateButton.addEventListener('click', () => {
            window.location.href = '/api/download_students_template';
        });
    }
    
    // Initialize logs download button
    const logsButton = document.getElementById('download-logs');
    if (logsButton) {
        logsButton.addEventListener('click', () => {
            window.location.href = '/api/download_logs';
        });
    }
    
    // Initialize view logs functionality
    const logsTableBody = document.getElementById('logs-table-body');
    if (logsTableBody) {
        // Load logs when page loads
        loadAttendanceLogs();
    }
});

// Function to load attendance logs
async function loadAttendanceLogs() {
    const logsTableBody = document.getElementById('logs-table-body');
    const logsLoadingIndicator = document.getElementById('logs-loading');
    
    if (logsLoadingIndicator) {
        logsLoadingIndicator.style.display = 'block';
    }
    
    try {
        const response = await fetch('/api/attendance_logs');
        const data = await response.json();
        
        if (data.success && logsTableBody) {
            const logs = data.logs;
            
            if (logs.length === 0) {
                logsTableBody.innerHTML = `
                    <tr>
                        <td colspan="7" class="text-center">No attendance records found</td>
                    </tr>
                `;
            } else {
                logsTableBody.innerHTML = '';
                
                // Sort logs by date (newest first) and then by admission number
                logs.sort((a, b) => {
                    const dateComparison = new Date(b.date) - new Date(a.date);
                    if (dateComparison !== 0) return dateComparison;
                    return a.admission_no.localeCompare(b.admission_no);
                });
                
                logs.forEach(log => {
                    const row = document.createElement('tr');
                    
                    // Determine status class
                    let statusClass = 'bg-secondary';
                    let statusText = 'Unknown';
                    
                    if (log.status === 'present') {
                        if (log.exit_time && log.exit_time.trim() !== '') {
                            statusClass = 'bg-success';
                            statusText = 'Completed';
                        } else {
                            statusClass = 'bg-primary';
                            statusText = 'In Progress';
                        }
                    }
                    
                    row.innerHTML = `
                        <td>${log.admission_no}</td>
                        <td>${log.register_no || 'N/A'}</td>
                        <td>${log.name}</td>
                        <td>${log.date}</td>
                        <td>${log.entry_time || '-'}</td>
                        <td>${log.exit_time || '-'}</td>
                        <td><span class="badge ${statusClass}">${statusText}</span></td>
                    `;
                    
                    logsTableBody.appendChild(row);
                });
            }
        } else {
            logsTableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="text-center text-danger">Error loading attendance records</td>
                </tr>
            `;
        }
    } catch (error) {
        console.error('Error loading logs:', error);
        if (logsTableBody) {
            logsTableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="text-center text-danger">Error loading attendance records</td>
                </tr>
            `;
        }
    } finally {
        if (logsLoadingIndicator) {
            logsLoadingIndicator.style.display = 'none';
        }
    }
}

// Optional: focus barcode input when page is visible (e.g. after tab switch)
if (typeof window !== 'undefined') {
    window.startScanning = function() {
        const barcodeInput = document.getElementById('barcode-input');
        if (barcodeInput) {
            try {
                barcodeInput.focus();
            } catch (error) {
                // Silently handle focus errors
            }
        }
    };
    window.stopScanning = function() { 
        // no-op for barcode input scanner
    };
}
