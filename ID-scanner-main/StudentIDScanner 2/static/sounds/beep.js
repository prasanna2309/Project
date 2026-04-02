/**
 * Sound utility for the barcode scanner
 */
class SoundPlayer {
    constructor() {
        this.audioContext = null;
        this.initialized = false;
        
        // Initialize the audio context
        this.init();
    }
    
    init() {
        try {
            // Create audio context (with browser compatibility)
            window.AudioContext = window.AudioContext || window.webkitAudioContext;
            this.audioContext = new AudioContext();
            this.initialized = true;
        } catch (e) {
            console.error('Web Audio API is not supported in this browser', e);
        }
    }
    
    /**
     * Play a beep sound
     * @param {number} frequency - Frequency in Hz
     * @param {number} duration - Duration in milliseconds
     * @param {string} type - Oscillator type: sine, square, sawtooth, triangle
     */
    playBeep(frequency = 800, duration = 150, type = 'sine') {
        // If audio context not initialized or is suspended, try to initialize/resume
        if (!this.initialized || this.audioContext.state === 'suspended') {
            this.init();
            this.audioContext.resume();
        }
        
        // Only proceed if initialized
        if (!this.initialized) return;
        
        try {
            // Create oscillator
            const oscillator = this.audioContext.createOscillator();
            const gainNode = this.audioContext.createGain();
            
            // Configure oscillator
            oscillator.type = type;
            oscillator.frequency.value = frequency;
            
            // Configure gain (volume)
            gainNode.gain.value = 0.2; // Low volume to avoid being too annoying
            
            // Connect nodes
            oscillator.connect(gainNode);
            gainNode.connect(this.audioContext.destination);
            
            // Start sound
            oscillator.start();
            
            // Stop after duration
            setTimeout(() => {
                oscillator.stop();
            }, duration);
        } catch (e) {
            console.error('Error playing beep sound', e);
        }
    }
    
    /**
     * Play a success beep (higher pitch, longer duration)
     */
    playSuccessBeep() {
        this.playBeep(1200, 200, 'sine');
    }
    
    /**
     * Play an error beep (lower pitch, multiple tones)
     */
    playErrorBeep() {
        if (!this.initialized) return;
        
        // Play two lower tones
        this.playBeep(300, 100, 'square');
        setTimeout(() => {
            this.playBeep(200, 150, 'square');
        }, 150);
    }
}

// Create global sound player instance
const soundPlayer = new SoundPlayer();
