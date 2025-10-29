
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { AppState, Point } from './types';
import { ShutterIcon, CameraIcon, RedoIcon, CheckIcon, DownloadIcon } from './components/Icons';

const ASPECT_RATIO = 3 / 4;
const CANVAS_WIDTH = 375;
const CANVAS_HEIGHT = CANVAS_WIDTH / ASPECT_RATIO;

// Helper to get touch/mouse coordinates relative to the canvas
const getCanvasCoordinates = (canvas: HTMLCanvasElement, event: MouseEvent | TouchEvent): Point => {
    const rect = canvas.getBoundingClientRect();
    let clientX, clientY;
    if (event instanceof MouseEvent) {
        clientX = event.clientX;
        clientY = event.clientY;
    } else {
        clientX = event.touches[0].clientX;
        clientY = event.touches[0].clientY;
    }
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY,
    };
};

const App: React.FC = () => {
    const [appState, setAppState] = useState<AppState>(AppState.START);
    const [stream, setStream] = useState<MediaStream | null>(null);
    const [originalImage, setOriginalImage] = useState<HTMLImageElement | null>(null);
    const [selectionPath, setSelectionPath] = useState<Point[]>([]);
    const [isDrawing, setIsDrawing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const animationFrameRef = useRef<number>();

    const startCamera = useCallback(async () => {
        setError(null);
        try {
            if (stream) {
                stream.getTracks().forEach(track => track.stop());
            }
            const newStream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: 'environment',
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
                },
                audio: false,
            });
            setStream(newStream);
            if (videoRef.current) {
                videoRef.current.srcObject = newStream;
            }
        } catch (err) {
            console.error("Error accessing camera:", err);
            setError("Could not access the camera. Please check permissions and try again.");
            setAppState(AppState.START);
        }
    }, [stream]);

    const stopCamera = useCallback(() => {
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
            setStream(null);
        }
        if (animationFrameRef.current) {
            cancelAnimationFrame(animationFrameRef.current);
        }
    }, [stream]);

    useEffect(() => {
        if ((appState === AppState.CAPTURE_INITIAL || appState === AppState.CAPTURE_COMPOSITE) && !stream) {
            startCamera();
        } else if (appState !== AppState.CAPTURE_INITIAL && appState !== AppState.CAPTURE_COMPOSITE && stream) {
            stopCamera();
        }
        // Cleanup on unmount
        return () => {
             if (stream) {
                stream.getTracks().forEach(track => track.stop());
             }
             if (animationFrameRef.current) {
                cancelAnimationFrame(animationFrameRef.current);
             }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [appState]);

    const handleCaptureInitial = () => {
        const canvas = canvasRef.current;
        const video = videoRef.current;
        if (canvas && video) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                ctx.drawImage(video, 0, 0);
                const img = new Image();
                img.onload = () => {
                    setOriginalImage(img);
                    setAppState(AppState.SELECT_AREA);
                };
                img.src = canvas.toDataURL('image/jpeg');
            }
        }
    };

    const drawSelectionPath = useCallback((ctx: CanvasRenderingContext2D, path: Point[]) => {
        if (path.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(path[0].x, path[0].y);
        for (let i = 1; i < path.length; i++) {
            ctx.lineTo(path[i].x, path[i].y);
        }
    }, []);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (appState === AppState.SELECT_AREA && canvas && originalImage) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
                canvas.width = originalImage.width;
                canvas.height = originalImage.height;
                ctx.drawImage(originalImage, 0, 0);
                
                if (selectionPath.length > 1) {
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
                    ctx.lineWidth = 10;
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                    ctx.setLineDash([15, 10]);
                    drawSelectionPath(ctx, selectionPath);
                    ctx.stroke();
                }
            }
        }
    }, [appState, originalImage, selectionPath, drawSelectionPath]);

    const handleDrawingStart = (e: React.MouseEvent | React.TouchEvent) => {
        e.preventDefault();
        if (appState !== AppState.SELECT_AREA || !canvasRef.current) return;
        setIsDrawing(true);
        const point = getCanvasCoordinates(canvasRef.current, e.nativeEvent);
        setSelectionPath([point]);
    };

    const handleDrawingMove = (e: React.MouseEvent | React.TouchEvent) => {
        e.preventDefault();
        if (!isDrawing || !canvasRef.current) return;
        const point = getCanvasCoordinates(canvasRef.current, e.nativeEvent);
        setSelectionPath(prev => [...prev, point]);
    };
    
    const handleDrawingEnd = () => {
        setIsDrawing(false);
    };

    const handleConfirmSelection = () => {
        if (selectionPath.length > 2) {
            setAppState(AppState.CAPTURE_COMPOSITE);
        } else {
            alert("Please draw a complete shape to select an area.");
        }
    };
    
    const renderCompositeFrame = useCallback(() => {
        const canvas = canvasRef.current;
        const video = videoRef.current;
        if (canvas && video && originalImage && selectionPath.length > 2) {
            const ctx = canvas.getContext('2d');
            if(ctx) {
                canvas.width = originalImage.width;
                canvas.height = originalImage.height;
                
                // 1. Draw original image
                ctx.drawImage(originalImage, 0, 0);

                // 2. Create clipping mask from selection
                ctx.save();
                drawSelectionPath(ctx, selectionPath);
                ctx.closePath();
                ctx.clip();
                
                // 3. Draw video inside the mask
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                
                // 4. Restore context to remove clip
                ctx.restore();
            }
        }
        animationFrameRef.current = requestAnimationFrame(renderCompositeFrame);
    }, [originalImage, selectionPath, drawSelectionPath]);

    useEffect(() => {
        if (appState === AppState.CAPTURE_COMPOSITE) {
            animationFrameRef.current = requestAnimationFrame(renderCompositeFrame);
        }
        return () => {
            if (animationFrameRef.current) {
                cancelAnimationFrame(animationFrameRef.current);
            }
        };
    }, [appState, renderCompositeFrame]);

    const handleCaptureComposite = () => {
        if (animationFrameRef.current) {
            cancelAnimationFrame(animationFrameRef.current);
        }
        setAppState(AppState.FINAL);
    };

    const handleDownload = () => {
        const canvas = canvasRef.current;
        if(canvas) {
            const link = document.createElement('a');
            link.download = 'photo-inception.png';
            link.href = canvas.toDataURL('image/png');
            link.click();
        }
    };

    const handleReset = () => {
        stopCamera();
        setOriginalImage(null);
        setSelectionPath([]);
        setIsDrawing(false);
        setError(null);
        if (canvasRef.current) {
            const ctx = canvasRef.current.getContext('2d');
            ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        }
        setAppState(AppState.START);
    };

    const renderContent = () => {
        switch (appState) {
            case AppState.START:
                return (
                    <div className="flex flex-col items-center justify-center text-center h-full p-8">
                        <h1 className="text-4xl font-bold text-white mb-2">Photo Inception</h1>
                        <p className="text-gray-300 mb-8">Create surreal images by replacing parts of a photo with another.</p>
                        {error && <p className="text-red-400 mb-4 bg-red-900/50 p-3 rounded-lg">{error}</p>}
                        <button onClick={() => setAppState(AppState.CAPTURE_INITIAL)} className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-full text-lg flex items-center gap-2 transition-transform transform hover:scale-105">
                            <CameraIcon className="w-6 h-6" />
                            Take a Photo
                        </button>
                    </div>
                );

            case AppState.CAPTURE_INITIAL:
            case AppState.CAPTURE_COMPOSITE:
                const isInitialCapture = appState === AppState.CAPTURE_INITIAL;
                return (
                    <div className="relative w-full h-full flex flex-col items-center justify-center bg-black">
                        <p className="absolute top-4 text-white bg-black/50 px-3 py-1 rounded-full text-sm z-10">
                            {isInitialCapture ? 'Step 1: Capture the base photo' : 'Step 3: Capture the replacement photo'}
                        </p>
                        <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
                        {appState === AppState.CAPTURE_COMPOSITE && (
                            <canvas ref={canvasRef} className="absolute top-0 left-0 w-full h-full object-cover pointer-events-none" />
                        )}
                         <div className="absolute bottom-0 left-0 right-0 p-6 flex justify-center bg-gradient-to-t from-black/70 to-transparent">
                            <button onClick={isInitialCapture ? handleCaptureInitial : handleCaptureComposite} className="w-20 h-20 rounded-full border-4 border-white bg-black/20 p-1 flex items-center justify-center transition-transform transform hover:scale-110 active:scale-95">
                                <ShutterIcon className="w-16 h-16" />
                            </button>
                        </div>
                    </div>
                );
            
            case AppState.SELECT_AREA:
                return (
                    <div className="relative w-full h-full flex flex-col items-center justify-center bg-black">
                         <p className="absolute top-4 text-white bg-black/50 px-3 py-1 rounded-full text-sm z-10">
                            Step 2: Draw on the image to select an area
                        </p>
                        <canvas
                            ref={canvasRef}
                            className="w-full h-full object-contain cursor-crosshair"
                            onMouseDown={handleDrawingStart}
                            onMouseMove={handleDrawingMove}
                            onMouseUp={handleDrawingEnd}
                            onMouseLeave={handleDrawingEnd}
                            onTouchStart={handleDrawingStart}
                            onTouchMove={handleDrawingMove}
                            onTouchEnd={handleDrawingEnd}
                        />
                         <div className="absolute bottom-0 left-0 right-0 p-4 flex justify-around bg-gradient-to-t from-black/70 to-transparent">
                            <button onClick={() => setSelectionPath([])} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-6 rounded-full flex items-center gap-2 transition-transform transform hover:scale-105">
                                <RedoIcon className="w-5 h-5" />
                                Redraw
                            </button>
                            <button onClick={handleConfirmSelection} className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-full flex items-center gap-2 transition-transform transform hover:scale-105 disabled:bg-gray-400 disabled:cursor-not-allowed" disabled={selectionPath.length < 3}>
                                <CheckIcon className="w-5 h-5" />
                                Confirm
                            </button>
                        </div>
                    </div>
                );
            
            case AppState.FINAL:
                return (
                    <div className="relative w-full h-full flex flex-col items-center justify-center bg-black">
                         <p className="absolute top-4 text-white bg-black/50 px-3 py-1 rounded-full text-sm z-10">
                            Your creation is complete!
                        </p>
                        <canvas ref={canvasRef} className="w-full h-full object-contain" />
                         <div className="absolute bottom-0 left-0 right-0 p-4 flex justify-around bg-gradient-to-t from-black/70 to-transparent">
                            <button onClick={handleReset} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-6 rounded-full flex items-center gap-2 transition-transform transform hover:scale-105">
                                <RedoIcon className="w-5 h-5" />
                                Start Over
                            </button>
                            <button onClick={handleDownload} className="bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-6 rounded-full flex items-center gap-2 transition-transform transform hover:scale-105">
                                <DownloadIcon className="w-5 h-5" />
                                Download
                            </button>
                        </div>
                    </div>
                );
            default:
                return null;
        }
    };

    return (
        <div className="w-screen max-w-sm h-[80vh] max-h-[812px] bg-gray-800 rounded-3xl shadow-2xl overflow-hidden ring-4 ring-gray-700/50 relative flex flex-col justify-center items-center font-sans">
           {renderContent()}
        </div>
    );
};

export default App;
