
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from './components/Button';
import { PremiumModal } from './components/PremiumModal';
import { simplifyText, transcribeImage, generateExplanationAudio, decodeBase64ToUint8, decodeAudioData } from './services/geminiService';
import { ExplanationResult, UserProfile } from './types';

const INITIAL_PROFILE: UserProfile = {
  isPremium: false,
  usage: {
    count: 0,
    lastDate: new Date().toISOString().split('T')[0]
  }
};

const App: React.FC = () => {
  const [inputText, setInputText] = useState('');
  const [result, setResult] = useState<ExplanationResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile>(INITIAL_PROFILE);
  const [error, setError] = useState<string | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('expliquepramim_v4_profile');
    if (saved) {
      const parsed: UserProfile = JSON.parse(saved);
      const today = new Date().toISOString().split('T')[0];
      if (parsed.usage.lastDate !== today) {
        parsed.usage.count = 0;
        parsed.usage.lastDate = today;
      }
      setUserProfile(parsed);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('expliquepramim_v4_profile', JSON.stringify(userProfile));
  }, [userProfile]);

  const handleUpgrade = useCallback(() => {
    setUserProfile(prev => ({ ...prev, isPremium: true }));
    setIsModalOpen(false);
  }, []);

  const stopCamera = useCallback(() => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  }, []);

  const startCamera = async () => {
    try {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } 
      });
      setIsCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 150);
    } catch (err) {
      setError("Câmera indisponível. Verifique as permissões do seu navegador.");
    }
  };

  const captureAndTranscribe = async () => {
    if (!videoRef.current || !canvasRef.current) return;
    setIsLoading(true);
    const canvas = canvasRef.current;
    const video = videoRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const base64 = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
      try {
        const text = await transcribeImage(base64);
        setInputText(prev => prev + (prev ? '\n' : '') + text);
        stopCamera();
      } catch (err: any) {
        setError("Não consegui ler o texto. Tente aproximar mais a câmera.");
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleExplain = async () => {
    if (!inputText.trim()) return;
    if (!userProfile.isPremium && userProfile.usage.count >= 3) {
      setIsModalOpen(true);
      return;
    }

    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
      const data = await simplifyText(inputText);
      setResult(data);
      setUserProfile(prev => ({
        ...prev,
        usage: { ...prev.usage, count: prev.usage.count + 1 }
      }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const toggleAudio = async () => {
    if (isPlaying) {
      audioSourceRef.current?.stop();
      setIsPlaying(false);
      return;
    }
    if (!result) return;

    try {
      setIsPlaying(true);
      const audioData = await generateExplanationAudio(result.explanation);
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const buffer = await decodeAudioData(decodeBase64ToUint8(audioData), audioContextRef.current);
      const source = audioContextRef.current.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContextRef.current.destination);
      source.onended = () => setIsPlaying(false);
      audioSourceRef.current = source;
      source.start();
    } catch (err) {
      setIsPlaying(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Banner Gradient */}
      <div className="fixed top-0 inset-x-0 h-80 bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 animate-gradient pointer-events-none" />
      
      <nav className="fixed top-0 inset-x-0 z-50 bg-white/20 backdrop-blur-xl border-b border-white/20 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3 group cursor-pointer" onClick={() => window.location.reload()}>
          <div className="w-10 h-10 bg-white rounded-2xl flex items-center justify-center shadow-xl shadow-indigo-500/20 group-hover:scale-110 transition-transform">
            <svg className="w-6 h-6 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
          <span className="text-xl font-extrabold text-white tracking-tight">Explique pra mim</span>
        </div>
        
        <div className="flex items-center gap-4">
          {!userProfile.isPremium ? (
            <div className="bg-white/10 border border-white/20 px-3 py-1.5 rounded-full backdrop-blur-md flex flex-col items-center">
              <div className="flex gap-1">
                {[1, 2, 3].map(n => (
                  <div key={n} className={`h-1.5 w-4 rounded-full transition-all duration-500 ${n <= userProfile.usage.count ? 'bg-white' : 'bg-white/30'}`} />
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-emerald-400 text-emerald-950 text-[10px] font-black px-4 py-1.5 rounded-full shadow-lg shadow-emerald-500/20 uppercase tracking-widest">
              Premium
            </div>
          )}
        </div>
      </nav>

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 pt-32 pb-32 relative z-10">
        {!result && (
          <header className="text-center mb-12 animate-in fade-in slide-in-from-top-10 duration-1000">
            <h1 className="text-4xl sm:text-7xl font-black text-white leading-[1.1] mb-6 drop-shadow-sm">
              Traduza o <br />
              <span className="text-indigo-100">mundo difícil.</span>
            </h1>
            <p className="text-lg sm:text-xl text-indigo-50 font-medium max-w-xl mx-auto opacity-90 leading-relaxed">
              Cole um texto ou aponte sua câmera. Explicamos jargões e termos técnicos com gentileza e clareza.
            </p>
          </header>
        )}

        {/* Action Card */}
        <div className={`transition-all duration-700 ease-out ${result ? 'scale-95 opacity-30 blur-sm pointer-events-none mb-12' : 'scale-100 mb-8'}`}>
          <div className="bg-white rounded-[2.5rem] shadow-2xl shadow-indigo-900/10 p-6 sm:p-10 border border-white relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-50 rounded-full -mr-16 -mt-16 blur-3xl pointer-events-none" />
            
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xs font-black text-slate-400 uppercase tracking-widest">Texto ou Documento</h2>
              {!isCameraActive && (
                <button 
                  onClick={startCamera} 
                  className="flex items-center gap-2 text-indigo-600 font-bold text-sm hover:bg-indigo-50 px-4 py-2 rounded-2xl transition-all"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  Scanear
                </button>
              )}
            </div>

            {isCameraActive ? (
              <div className="relative rounded-[2rem] overflow-hidden bg-slate-900 aspect-video mb-6 border-4 border-slate-50 shadow-inner">
                <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
                <div className="absolute inset-0 border-2 border-indigo-400/30 m-8 rounded-2xl pointer-events-none">
                  <div className="absolute inset-0 bg-gradient-to-b from-transparent via-indigo-500/20 to-transparent h-1 animate-[scan_2s_infinite]" />
                </div>
                <div className="absolute bottom-6 inset-x-0 flex justify-center gap-4 px-6">
                  <button onClick={stopCamera} className="bg-white/10 backdrop-blur-md text-white px-6 py-3 rounded-2xl text-sm font-bold border border-white/20">Sair</button>
                  <button onClick={captureAndTranscribe} disabled={isLoading} className="bg-indigo-600 text-white px-10 py-3 rounded-2xl text-sm font-black shadow-xl flex-1 max-w-[240px]">
                    {isLoading ? 'Extraindo...' : 'Capturar Texto'}
                  </button>
                </div>
              </div>
            ) : (
              <textarea 
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Insira aqui aquele parágrafo confuso..."
                className="w-full h-56 p-6 text-lg text-slate-700 bg-slate-50 rounded-[2rem] focus:ring-4 focus:ring-indigo-100 border-none outline-none transition-all placeholder:text-slate-300 custom-scrollbar resize-none leading-relaxed"
              />
            )}

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-6">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-widest">{inputText.length} caracteres</span>
              <Button 
                onClick={handleExplain} 
                isLoading={isLoading && !isCameraActive} 
                disabled={!inputText.trim() || isCameraActive}
                className="w-full sm:w-auto px-12 py-5 text-base shadow-2xl shadow-indigo-600/20 rounded-2xl"
              >
                Simplificar Agora
              </Button>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-8 p-6 bg-rose-50 text-rose-600 rounded-3xl text-sm font-bold border border-rose-100 text-center shadow-lg animate-in zoom-in-95">
            {error}
          </div>
        )}

        {/* Beautiful Results */}
        {result && (
          <div className="space-y-10 animate-in fade-in zoom-in-95 duration-700">
            {/* Main Result Card */}
            <div className="bg-white rounded-[3rem] p-10 sm:p-14 shadow-3xl shadow-slate-900/5 relative overflow-hidden group">
              <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-50 rounded-full -mr-20 -mt-20 blur-3xl opacity-50 pointer-events-none group-hover:scale-110 transition-transform duration-1000" />
              
              <div className="flex items-center justify-between mb-10 relative z-10">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center shadow-lg shadow-indigo-200">
                    <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <h2 className="text-sm font-black text-slate-400 uppercase tracking-[0.2em]">Sua Explicação</h2>
                </div>
                
                <button 
                  onClick={toggleAudio}
                  disabled={isLoading}
                  className={`flex items-center gap-3 px-6 py-3 rounded-full transition-all active:scale-95 ${isPlaying ? 'bg-indigo-600 text-white shadow-xl' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                >
                  {isPlaying ? (
                    <div className="flex gap-1 items-end h-4">
                      {[0.1, 0.2, 0.3, 0.4].map(delay => (
                        <div key={delay} className="w-1 bg-white rounded-full animate-bounce" style={{animationDelay: `${delay}s`}} />
                      ))}
                    </div>
                  ) : (
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                    </svg>
                  )}
                  <span className="font-bold text-sm uppercase tracking-widest">{isPlaying ? 'Ouvindo' : 'Ouvir'}</span>
                </button>
              </div>

              <p className="text-2xl sm:text-4xl font-extrabold text-slate-900 leading-[1.3] tracking-tight relative z-10">
                {result.explanation}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Summary Points */}
              <div className="bg-emerald-50 rounded-[2.5rem] p-10 border border-emerald-100/50">
                <h3 className="text-lg font-black text-emerald-900 mb-8 flex items-center gap-3">
                  <div className="w-2 h-7 bg-emerald-500 rounded-full" />
                  O essencial
                </h3>
                <div className="space-y-6">
                  {result.summary.map((point, i) => (
                    <div key={i} className="flex gap-5 group items-start animate-in slide-in-from-left-4" style={{animationDelay: `${i*100}ms`}}>
                      <div className="flex-shrink-0 w-8 h-8 bg-emerald-500 text-white rounded-xl flex items-center justify-center text-xs font-black shadow-lg shadow-emerald-500/20">
                        {i + 1}
                      </div>
                      <p className="text-emerald-900 font-semibold leading-relaxed pt-1">{point}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Glossary */}
              <div className="bg-indigo-50 rounded-[2.5rem] p-10 border border-indigo-100/50">
                <h3 className="text-lg font-black text-indigo-900 mb-8 flex items-center gap-3">
                   <div className="w-2 h-7 bg-indigo-500 rounded-full" />
                   Glossário
                </h3>
                <div className="space-y-6">
                  {result.simplifiedTerms.map((term, i) => (
                    <div key={i} className="bg-white/60 p-5 rounded-3xl border border-white hover:border-indigo-200 transition-colors animate-in slide-in-from-right-4" style={{animationDelay: `${i*100}ms`}}>
                      <span className="block text-[10px] font-black text-indigo-500 uppercase tracking-widest mb-2">{term.original}</span>
                      <p className="text-indigo-900 font-bold leading-relaxed">{term.simplified}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-center pt-8">
              <button 
                onClick={() => { 
                  setResult(null); 
                  setInputText(''); 
                  if (isPlaying) { audioSourceRef.current?.stop(); setIsPlaying(false); }
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="flex items-center gap-3 px-8 py-5 bg-white hover:bg-slate-100 text-slate-500 hover:text-indigo-600 font-black text-xs uppercase tracking-[0.2em] rounded-3xl border border-slate-200 shadow-sm transition-all"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" />
                </svg>
                Nova Simplificação
              </button>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200/50 bg-white/50 backdrop-blur-md px-6 py-16 relative z-10">
        <div className="max-w-4xl mx-auto flex flex-col md:flex-row items-center justify-between gap-10">
          <div className="text-center md:text-left">
             <div className="flex items-center gap-2 mb-4 justify-center md:justify-start opacity-40">
                <div className="w-5 h-5 bg-slate-900 rounded-lg" />
                <span className="text-sm font-black text-slate-900 uppercase tracking-widest">Explique pra mim</span>
             </div>
             <p className="text-xs text-slate-400 max-w-xs font-medium leading-relaxed">Criado para tornar a informação clara, gentil e acessível para todos, sem exceção.</p>
          </div>
          
          <div className="flex items-center gap-8 text-[10px] font-black text-slate-400 uppercase tracking-widest">
            <button onClick={() => { localStorage.clear(); window.location.reload(); }} className="hover:text-rose-500 transition-colors">Zerar App</button>
            <span className="opacity-40">v4.0.0 Diamond</span>
          </div>
        </div>
      </footer>

      <canvas ref={canvasRef} className="hidden" />
      <PremiumModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onUpgrade={handleUpgrade} />
      
      <style>{`
        @keyframes scan {
          0% { transform: translateY(0); opacity: 0; }
          20% { opacity: 1; }
          80% { opacity: 1; }
          100% { transform: translateY(300px); opacity: 0; }
        }
        .shadow-3xl {
          box-shadow: 0 40px 80px -20px rgba(15, 23, 42, 0.08);
        }
      `}</style>
    </div>
  );
};

export default App;
