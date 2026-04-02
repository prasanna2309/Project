/**
 * Barcode input scanner — for USB barcode scanners that act as keyboards.
 * Listens on the whole document so scans are captured even when the input doesn't have focus.
 * Scanner types the barcode and sends Enter (or Tab); we capture and submit.
 */
class BarcodeInputScanner {
    constructor(inputElement, options = {}) {
        this.inputElement = inputElement;
        this.apiUrl = options.apiUrl || '/api/scan_barcode_text';
        this.onBarcodeDetected = null;
        this.lastDetectedBarcode = null;
        this.lastDetectionTime = 0;
        this.cooldownPeriod = options.cooldownPeriod || 1000;
        // Buffer for document-level capture (scanner types fast, we capture all keys)
        this._buffer = '';
        this._lastKeyTime = 0;
        this._bufferTimeout = null;
        this._bufferMaxIdleMs = 150;
    }

    start() {
        if (!this.inputElement) return;
        this._boundKeyDown = this._handleKeyDown.bind(this);
        this._boundDocKeyDown = this._handleDocumentKeyDown.bind(this);
        // Listen on the input for Enter when user types manually
        this.inputElement.addEventListener('keydown', this._boundKeyDown);
        // Listen on document so we capture scanner input even when input doesn't have focus
        document.addEventListener('keydown', this._boundDocKeyDown, true);
        this.inputElement.focus();
    }

    stop() {
        if (!this.inputElement || !this._boundKeyDown) return;
        this.inputElement.removeEventListener('keydown', this._boundKeyDown);
        document.removeEventListener('keydown', this._boundDocKeyDown, true);
        this._boundKeyDown = null;
        this._boundDocKeyDown = null;
        if (this._bufferTimeout) {
            clearTimeout(this._bufferTimeout);
            this._bufferTimeout = null;
        }
    }

    _handleKeyDown(e) {
        if (e.key === 'Enter' || e.key === 'Tab') {
            e.preventDefault();
            this._submitBarcode();
        }
    }

    _handleDocumentKeyDown(e) {
        const key = e.key;
        const now = Date.now();

        // Terminator keys: submit whatever we have (from buffer or input)
        if (key === 'Enter' || key === 'Tab') {
            const fromBuffer = this._buffer.replace(/[\x00-\x1F\x7F]/g, '').trim();
            const fromInput = (this.inputElement && this.inputElement.value) ? this.inputElement.value.replace(/[\x00-\x1F\x7F]/g, '').trim() : '';
            const toSubmit = fromBuffer || fromInput;
            if (toSubmit) {
                e.preventDefault();
                e.stopPropagation();
                this._buffer = '';
                if (this._bufferTimeout) {
                    clearTimeout(this._bufferTimeout);
                    this._bufferTimeout = null;
                }
                this._submitBarcodeWithValue(toSubmit);
            }
            return;
        }

        // Printable character: add to buffer (scanner types into whatever has focus; we capture at document level too)
        if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const isInputFocused = this.inputElement && document.activeElement === this.inputElement;
            if (!isInputFocused) {
                // Focus is elsewhere — scanner input is coming to document; buffer it and put in input
                e.preventDefault();
                e.stopPropagation();
                if (now - this._lastKeyTime > this._bufferMaxIdleMs) {
                    this._buffer = '';
                }
                this._lastKeyTime = now;
                this._buffer += key;
                this.inputElement.value = this._buffer;
                this.inputElement.focus();
                if (this._bufferTimeout) clearTimeout(this._bufferTimeout);
                this._bufferTimeout = setTimeout(() => {
                    this._bufferTimeout = null;
                    this._buffer = '';
                }, this._bufferMaxIdleMs + 50);
            } else {
                // Input has focus — clear buffer so we use input value on Enter
                if (now - this._lastKeyTime > this._bufferMaxIdleMs) {
                    this._buffer = '';
                }
                this._lastKeyTime = now;
            }
        }
    }

    _submitBarcode() {
        const fromBuffer = this._buffer.trim();
        const fromInput = (this.inputElement && this.inputElement.value) ? this.inputElement.value.trim() : '';
        let toSubmit = fromBuffer || fromInput;
        toSubmit = toSubmit.replace(/^\s+|\s+$/g, '').replace(/[\x00-\x1F\x7F]/g, '');
        if (!toSubmit) return;
        this._buffer = '';
        if (this._bufferTimeout) {
            clearTimeout(this._bufferTimeout);
            this._bufferTimeout = null;
        }
        this._submitBarcodeWithValue(toSubmit);
    }

    async _submitBarcodeWithValue(barcodeValue) {
        const originalValue = String(barcodeValue).replace(/^\s+|\s+$/g, '').replace(/[\x00-\x1F\x7F]/g, '');
        if (!originalValue) return;
        if (this.inputElement) {
            this.inputElement.value = '';
            this.inputElement.disabled = true;
        }

        try {
            const response = await fetch(this.apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ barcode: originalValue })
            });

            let result;
            try {
                result = await response.json();
            } catch (parseError) {
                if (this.onBarcodeDetected) {
                    this.onBarcodeDetected({
                        success: false,
                        barcode: originalValue,
                        message: `Server error (${response.status})`
                    });
                }
                return;
            }

            if (!response.ok) {
                if (this.onBarcodeDetected) {
                    this.onBarcodeDetected({
                        success: false,
                        barcode: originalValue,
                        message: result.message || 'Server error'
                    });
                }
                return;
            }

            if (result.success && result.barcode) {
                const now = Date.now();
                if (
                    this.lastDetectedBarcode !== result.barcode ||
                    (now - this.lastDetectionTime) > this.cooldownPeriod
                ) {
                    this.lastDetectedBarcode = result.barcode;
                    this.lastDetectionTime = now;
                    if (this.onBarcodeDetected) {
                        this.onBarcodeDetected(result);
                    }
                }
            } else {
                if (this.onBarcodeDetected) {
                    this.onBarcodeDetected(result);
                }
            }
        } catch (err) {
            if (this.onBarcodeDetected) {
                this.onBarcodeDetected({
                    success: false,
                    barcode: originalValue,
                    message: 'Network error. Please check your connection.'
                });
            }
        } finally {
            if (this.inputElement) {
                this.inputElement.disabled = false;
                this.inputElement.focus();
            }
        }
    }
}
