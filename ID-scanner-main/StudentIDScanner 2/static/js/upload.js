/**
 * Upload functionality for student registration system
 */

document.addEventListener('DOMContentLoaded', function() {
    // Check if we're on the upload page
    const uploadForm = document.getElementById('upload-form');
    const templateButton = document.getElementById('download-template');
    const fileUploadArea = document.querySelector('.file-upload-area');
    
    if (uploadForm) {
        initializeUploadForm();
    }
    
    if (fileUploadArea) {
        initializeDragAndDrop();
    }
    
    if (templateButton) {
        templateButton.addEventListener('click', function() {
            window.location.href = '/api/download_students_template';
        });
    }
});

/**
 * Initialize the upload form submission handler
 */
function initializeUploadForm() {
    const uploadForm = document.getElementById('upload-form');
    
    uploadForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const fileInput = document.getElementById('student-file');
        
        if (!fileInput.files.length) {
            showAlert('Please select a file to upload', 'danger');
            return;
        }
        
        const file = fileInput.files[0];
        
        if (!file.name.endsWith('.xlsx')) {
            showAlert('Please upload an Excel (.xlsx) file', 'danger');
            return;
        }
        
        // Create a FormData object to send the file
        const formData = new FormData();
        formData.append('file', file);
        
        try {
            // Show loading state
            const submitButton = uploadForm.querySelector('button[type="submit"]');
            const originalText = submitButton.innerHTML;
            submitButton.disabled = true;
            submitButton.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Uploading...';
            
            // Submit the form
            const response = await fetch('/api/upload_students', {
                method: 'POST',
                body: formData
            });
            
            // Parse the response
            const result = await response.json();
            
            // Reset the button
            submitButton.disabled = false;
            submitButton.innerHTML = originalText;
            
            // Show result
            if (result.success) {
                showAlert('Student data uploaded successfully!', 'success');
                fileInput.value = '';
            } else {
                showAlert(`Error: ${result.message}`, 'danger');
            }
        } catch (error) {
            console.error('Error uploading file:', error);
            showAlert('An error occurred while uploading the file', 'danger');
            
            // Reset the submit button
            const submitButton = uploadForm.querySelector('button[type="submit"]');
            submitButton.disabled = false;
            submitButton.innerHTML = '<i class="fas fa-upload"></i> Upload Student Data';
        }
    });
}

/**
 * Initialize drag and drop functionality for file upload area
 */
function initializeDragAndDrop() {
    const fileUploadArea = document.querySelector('.file-upload-area');
    const fileInput = document.getElementById('student-file');
    
    if (!fileUploadArea || !fileInput) return;
    
    // Prevent default drag behaviors
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        fileUploadArea.addEventListener(eventName, preventDefaults, false);
        document.body.addEventListener(eventName, preventDefaults, false);
    });
    
    // Highlight drop area when item is dragged over it
    ['dragenter', 'dragover'].forEach(eventName => {
        fileUploadArea.addEventListener(eventName, highlight, false);
    });
    
    // Remove highlight when item is dragged away
    ['dragleave', 'drop'].forEach(eventName => {
        fileUploadArea.addEventListener(eventName, unhighlight, false);
    });
    
    // Handle dropped files
    fileUploadArea.addEventListener('drop', handleDrop, false);
    
    // Prevent the browser from opening the file
    function preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }
    
    // Add highlight class
    function highlight() {
        fileUploadArea.classList.add('highlight');
    }
    
    // Remove highlight class
    function unhighlight() {
        fileUploadArea.classList.remove('highlight');
    }
    
    // Handle the dropped files
    function handleDrop(e) {
        const dt = e.dataTransfer;
        const files = dt.files;
        
        if (files.length > 0) {
            fileInput.files = files;
            
            // Show the filename
            const fileNameElement = document.createElement('p');
            fileNameElement.classList.add('mt-2', 'file-name');
            fileNameElement.textContent = `Selected file: ${files[0].name}`;
            
            // Remove previous filename display
            const previousFileName = fileUploadArea.querySelector('.file-name');
            if (previousFileName) {
                previousFileName.remove();
            }
            
            // Add new filename display
            fileUploadArea.appendChild(fileNameElement);
            
            // Check file format
            if (!files[0].name.endsWith('.xlsx')) {
                showAlert('Please upload an Excel (.xlsx) file', 'warning');
            }
        }
    }
}

/**
 * Show an alert message
 * 
 * @param {string} message - The message to display
 * @param {string} type - The alert type: success, danger, warning, info
 */
function showAlert(message, type = 'info') {
    // Create alert element
    const alertDiv = document.createElement('div');
    alertDiv.className = `alert alert-${type} alert-dismissible fade show`;
    alertDiv.role = 'alert';
    
    // Add icon based on type
    let icon = 'info-circle';
    
    if (type === 'success') icon = 'check-circle';
    else if (type === 'danger') icon = 'exclamation-triangle';
    else if (type === 'warning') icon = 'exclamation-circle';
    
    // Set alert content
    alertDiv.innerHTML = `
        <i class="fas fa-${icon} me-2"></i>
        ${message}
        <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    `;
    
    // Find the container for the alert
    const container = document.querySelector('.upload-container');
    
    if (container) {
        // Insert at the beginning of container
        container.insertBefore(alertDiv, container.firstChild);
        
        // Auto-remove after 5 seconds
        setTimeout(() => {
            alertDiv.classList.remove('show');
            
            // Wait for the fade out animation to complete
            setTimeout(() => {
                alertDiv.remove();
            }, 150);
        }, 5000);
    }
}
