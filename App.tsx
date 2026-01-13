
import React, { useState, useEffect, useRef } from 'react';
import { detectProjectFeatures, generateStoryboard, generateSlideImage, generateSlideAudio } from './services/gemini';
import { CRMAnalysis, AppState, PresentationSlide, SupportedLanguage, DetectedFlow, UserPersona, VoiceName } from './types';
import { ApiKeySelection } from './components/ApiKeySelection';
import JSZip from 'jszip';

const LANGUAGES: SupportedLanguage[] = ['English', 'Spanish', 'French', 'German', 'Chinese', 'Japanese', 'Portuguese', 'Italian', 'Hindi', 'Nepali'];

const PERSONAS: { id: UserPersona; name: string; icon: string; desc: string }[] = [
  { id: 'Sales', name: 'Sales Executive', icon: '💰', desc: 'Focus on revenue, ROI, and closing deals.' },
  { id: 'Technical', name: 'Software Architect', icon: '🛠️', desc: 'Deep dive into stack, security, and scalability.' },
  { id: 'Investor', name: 'VC / Founder', icon: '🚀', desc: 'Market moat, growth metrics, and big picture.' },
  { id: 'Onboarding', name: 'Success Coach', icon: '🤝', desc: 'Step-by-step guides for user adoption.' }
];

const VOICES: { id: VoiceName; name: string; gender: string }[] = [
  { id: 'Kore', name: 'Kore (Energetic)', gender: 'Female' },
  { id: 'Charon', name: 'Charon (Deep)', gender: 'Male' },
  { id: 'Fenrir', name: 'Fenrir (Steady)', gender: 'Male' },
  { id: 'Puck', name: 'Puck (Friendly)', gender: 'Male' },
  { id: 'Aoede', name: 'Aoede (Classic)', gender: 'Female' }
];

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>(AppState.SELECTING_LANGUAGE);
  const [selectedLanguage, setSelectedLanguage] = useState<SupportedLanguage>('English');
  const [selectedPersona, setSelectedPersona] = useState<UserPersona>('Sales');
  const [selectedVoice, setSelectedVoice] = useState<VoiceName>('Kore');
  const [code, setCode] = useState<string>('');
  const [userContext, setUserContext] = useState<string>('');
  const [analysis, setAnalysis] = useState<CRMAnalysis | null>(null);
  const [selectedFlowId, setSelectedFlowId] = useState<string | null>(null);
  const [currentSlideIndex, setCurrentSlideIndex] = useState<number>(0);
  const [hasApiKey, setHasApiKey] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [loadingMessage, setLoadingMessage] = useState<string>('');
  const [isAudioPlaying, setIsAudioPlaying] = useState<boolean>(false);
  const [isZipping, setIsZipping] = useState<boolean>(false);
  const [fileCount, setFileCount] = useState<number>(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const checkKey = async () => {
      // @ts-ignore
      if (window.aistudio) {
        // @ts-ignore
        const selected = await window.aistudio.hasSelectedApiKey();
        setHasApiKey(selected);
      }
    };
    checkKey();
  }, []);

  // Update voice when persona changes, but allow manual override later
  useEffect(() => {
    const defaultVoice: Record<UserPersona, VoiceName> = {
      Sales: 'Kore',
      Technical: 'Charon',
      Investor: 'Fenrir',
      Onboarding: 'Puck'
    };
    setSelectedVoice(defaultVoice[selectedPersona]);
  }, [selectedPersona]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.endsWith('.zip')) {
      setError("Please upload a valid .zip file.");
      return;
    }

    setIsZipping(true);
    setError('');
    try {
      const zip = new JSZip();
      const content = await zip.loadAsync(file);
      let combinedCode = "";
      let count = 0;
      const allowedExtensions = ['.ts', '.tsx', '.js', '.jsx', '.py', '.java', '.c', '.cpp', '.html', '.css', '.json', '.php', '.go', '.rb'];
      const ignoredFolders = ['node_modules', '.git', 'dist', 'build', 'vendor', '.next', '.cache', 'target'];
      const filePromises: Promise<void>[] = [];

      content.forEach((relativePath, zipEntry) => {
        if (zipEntry.dir) return;
        const isIgnored = ignoredFolders.some(folder => relativePath.includes(folder));
        const hasAllowedExt = allowedExtensions.some(ext => relativePath.toLowerCase().endsWith(ext));
        if (!isIgnored && hasAllowedExt) {
          const promise = zipEntry.async("string").then(text => {
            combinedCode += `\n\n// --- FILE: ${relativePath} ---\n${text.slice(0, 5000)}`;
            count++;
          });
          filePromises.push(promise);
        }
      });

      await Promise.all(filePromises);
      if (count === 0) throw new Error("No source code files found.");
      setFileCount(count);
      setCode(combinedCode.slice(0, 500000));
      setError('');
    } catch (err: any) {
      setError("Error processing ZIP: " + err.message);
    } finally {
      setIsZipping(false);
    }
  };

  const stopAudio = () => {
    if (audioSourceRef.current) {
      try { audioSourceRef.current.stop(); } catch(e) {}
      audioSourceRef.current = null;
    }
    setIsAudioPlaying(false);
  };

  const playSlideAudio = (slide: PresentationSlide) => {
    stopAudio();
    if (!slide.audioBuffer || !audioCtxRef.current) return;
    const source = audioCtxRef.current.createBufferSource();
    source.buffer = slide.audioBuffer;
    source.connect(audioCtxRef.current.destination);
    source.onended = () => setIsAudioPlaying(false);
    audioSourceRef.current = source;
    setIsAudioPlaying(true);
    source.start(0);
  };

  const handleInitialAnalysis = async () => {
    if (!code.trim()) return;
    setAppState(AppState.ANALYZING_FEATURES);
    setLoadingMessage("Analyzing Deep Logic & Workflows...");
    try {
      const result = await detectProjectFeatures(code, selectedLanguage, userContext);
      setAnalysis(result);
      setAppState(AppState.SELECTING_FEATURES);
    } catch (err: any) {
      setError(err.message || 'Workflow detection failed.');
      setAppState(AppState.ERROR);
    }
  };

  const handleGenerateTour = async (flowId: string) => {
    if (!analysis) return;
    const flow = analysis.suggestedFlows.find(f => f.id === flowId);
    if (!flow) return;
    
    setSelectedFlowId(flowId);
    setAppState(AppState.GENERATING_STORYBOARD);
    setLoadingMessage(`Designing "${flow.title}" Strategy...`);
    
    try {
      const slides = await generateStoryboard(code, flow, analysis.techStack, selectedLanguage, selectedPersona);
      
      setAppState(AppState.GENERATING_ASSETS);
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }

      const updatedSlides = [...slides];
      for (let i = 0; i < updatedSlides.length; i++) {
        setLoadingMessage(`Rendering Slide ${i + 1}/${updatedSlides.length}: ${updatedSlides[i].title}...`);
        const [imageUri, audioBuffer] = await Promise.all([
          generateSlideImage(updatedSlides[i].imagePrompt),
          generateSlideAudio(updatedSlides[i].script, audioCtxRef.current, selectedVoice)
        ]);
        updatedSlides[i].imageUri = imageUri;
        updatedSlides[i].audioBuffer = audioBuffer;
      }

      setAnalysis({ ...analysis, slides: updatedSlides });
      setAppState(AppState.PRESENTING);
      setCurrentSlideIndex(0);
      setTimeout(() => playSlideAudio(updatedSlides[0]), 500);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Tour generation failed.');
      setAppState(AppState.ERROR);
    }
  };

  const reset = () => {
    stopAudio();
    setAppState(AppState.SELECTING_LANGUAGE);
    setAnalysis(null);
    setCode('');
    setUserContext('');
    setSelectedFlowId(null);
    setFileCount(0);
    setCurrentSlideIndex(0);
    setError('');
  };

  if (!hasApiKey) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <ApiKeySelection onKeySelected={() => setHasApiKey(true)} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 selection:bg-blue-500/30 font-inter">
      <nav className="border-b border-slate-800 bg-slate-900/50 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-tr from-indigo-600 to-violet-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <svg className="h-6 w-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
            </div>
            <h1 className="text-xl font-black tracking-tight text-white uppercase italic">Code Alchemy</h1>
          </div>
          {appState !== AppState.SELECTING_LANGUAGE && (
            <div className="flex items-center gap-6">
              <div className="hidden md:flex flex-col items-end">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{selectedLanguage}</span>
                <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-widest">{selectedPersona} Mode</span>
              </div>
              <button onClick={reset} className="text-xs bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg transition-colors border border-slate-700">New Scan</button>
            </div>
          )}
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-12">
        {appState === AppState.SELECTING_LANGUAGE && (
          <div className="max-w-4xl mx-auto space-y-12 text-center animate-in fade-in slide-in-from-bottom-8 duration-700">
            <div className="space-y-4">
              <h2 className="text-6xl font-black text-white tracking-tighter">Select Language</h2>
              <p className="text-slate-400 text-xl max-w-xl mx-auto font-light leading-relaxed">Choose the target language for your automated CRM strategy tour.</p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {LANGUAGES.map(lang => (
                <button
                  key={lang}
                  onClick={() => { setSelectedLanguage(lang); setAppState(AppState.SELECTING_PERSONA); }}
                  className="group relative p-8 bg-slate-900 border border-slate-800 rounded-3xl hover:border-indigo-500 hover:bg-indigo-500/5 transition-all duration-300"
                >
                  <div className="text-xl font-bold text-slate-300 group-hover:text-white group-hover:scale-110 transition-transform">{lang}</div>
                  <div className="absolute inset-0 bg-indigo-500/10 opacity-0 group-hover:opacity-100 rounded-3xl transition-opacity" />
                </button>
              ))}
            </div>
          </div>
        )}

        {appState === AppState.SELECTING_PERSONA && (
          <div className="max-w-5xl mx-auto space-y-12 text-center animate-in fade-in slide-in-from-bottom-8 duration-700">
            <div className="space-y-4">
              <h2 className="text-6xl font-black text-white tracking-tighter">Define the Strategy</h2>
              <p className="text-slate-400 text-xl max-w-xl mx-auto font-light leading-relaxed">Who are you presenting to? The AI will adapt the tone, focus, and vocabulary.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {PERSONAS.map(p => (
                <button
                  key={p.id}
                  onClick={() => { setSelectedPersona(p.id); setAppState(AppState.IDLE); }}
                  className="group relative p-8 bg-slate-900 border border-slate-800 rounded-[32px] hover:border-indigo-500 hover:bg-indigo-500/5 transition-all duration-300 text-left"
                >
                  <div className="flex items-center gap-4 mb-3">
                    <span className="text-4xl">{p.icon}</span>
                    <h3 className="text-2xl font-bold text-white">{p.name}</h3>
                  </div>
                  <p className="text-slate-500 text-lg group-hover:text-slate-400">{p.desc}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {appState === AppState.IDLE && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
            <div className="space-y-8 animate-in slide-in-from-left-8 duration-700">
              <div className="space-y-4">
                <h2 className="text-5xl font-black text-white tracking-tight leading-[1.1]">Transform Code into <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-purple-500">Business Strategy.</span></h2>
                <p className="text-slate-400 text-lg">Upload your codebase. Our advanced AI scans for commercial value, identifies user journeys, and generates a persuasive cinematic demo.</p>
              </div>

              <div className="space-y-6">
                <div 
                  onClick={() => fileInputRef.current?.click()}
                  className={`relative border-2 border-dashed rounded-[32px] p-10 text-center cursor-pointer transition-all ${isZipping ? 'bg-slate-800/50 border-indigo-500 shadow-2xl shadow-indigo-500/20' : 'border-slate-800 hover:border-indigo-500/50 hover:bg-indigo-500/5'}`}
                >
                  <input ref={fileInputRef} type="file" accept=".zip" onChange={handleFileUpload} className="hidden" />
                  <div className="flex flex-col items-center gap-4">
                    {isZipping ? (
                      <div className="w-12 h-12 border-4 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin" />
                    ) : (
                      <div className="w-16 h-16 bg-indigo-600/10 rounded-full flex items-center justify-center text-indigo-500 shadow-inner">
                        <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                      </div>
                    )}
                    <div className="space-y-1">
                      <p className="text-xl font-bold text-white">{isZipping ? 'Analyzing Structure...' : 'Upload .ZIP Codebase'}</p>
                      <p className="text-slate-500 text-sm">{fileCount > 0 ? `${fileCount} source files parsed` : 'Supports all major frameworks'}</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="block text-sm font-bold text-indigo-300 uppercase tracking-widest pl-2">System Context</label>
                    <div className="flex gap-2 items-center">
                       <span className="text-[10px] text-slate-500 uppercase tracking-widest">Narrator:</span>
                       <select 
                        value={selectedVoice}
                        onChange={(e) => setSelectedVoice(e.target.value as VoiceName)}
                        className="bg-slate-900 border border-slate-700 text-white text-xs rounded-lg px-2 py-1 focus:outline-none focus:border-indigo-500"
                       >
                         {VOICES.map(v => (
                           <option key={v.id} value={v.id}>{v.name}</option>
                         ))}
                       </select>
                    </div>
                  </div>
                  <textarea
                    value={userContext}
                    onChange={(e) => setUserContext(e.target.value)}
                    placeholder="E.g. This CRM focuses on real-time AI insights for healthcare sales. The key differentiator is the 'Predictive Lead Scoring' module which uses historical patient data..."
                    className="w-full h-40 bg-slate-900/50 border border-slate-700 rounded-[24px] p-6 text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all resize-none shadow-inner"
                  />
                  <p className="text-xs text-slate-500 pl-2">Provide specific goals or unique features to guide the AI analysis.</p>
                </div>
              </div>

              <button
                onClick={handleInitialAnalysis}
                disabled={!code.trim() || isZipping}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-6 rounded-3xl text-xl shadow-2xl shadow-indigo-600/30 transition-all hover:scale-[1.01] active:scale-95 disabled:grayscale disabled:opacity-50"
              >
                Run Deep Code Analysis
              </button>
            </div>
            <div className="hidden lg:block relative animate-in zoom-in duration-1000">
               <div className="absolute -inset-10 bg-indigo-500/10 blur-[100px] rounded-full" />
               <div className="relative bg-slate-900/40 border border-slate-800 p-8 rounded-[48px] backdrop-blur-3xl shadow-3xl">
                  <div className="space-y-6">
                    <div className="h-6 w-1/2 bg-slate-800 rounded-full animate-pulse" />
                    <div className="aspect-video bg-slate-800/50 rounded-[32px] flex items-center justify-center border border-white/5">
                       <svg className="w-16 h-16 text-slate-700" fill="currentColor" viewBox="0 0 20 20"><path d="M2 6a2 2 0 012-2h12a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" /><path d="M10 10l4 3H6l4-3z" /></svg>
                    </div>
                    <div className="space-y-3">
                       <div className="h-3 w-full bg-slate-800 rounded-full" />
                       <div className="h-3 w-5/6 bg-slate-800 rounded-full" />
                    </div>
                  </div>
               </div>
            </div>
          </div>
        )}

        {(appState === AppState.ANALYZING_FEATURES || appState === AppState.GENERATING_STORYBOARD || appState === AppState.GENERATING_ASSETS) && (
          <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-16 text-center animate-in fade-in duration-1000">
             <div className="relative">
                <div className="w-48 h-48 border-[12px] border-indigo-500/10 border-t-indigo-500 rounded-full animate-spin" />
                <div className="absolute inset-0 flex items-center justify-center">
                   <div className="w-24 h-24 bg-indigo-600 rounded-full flex items-center justify-center shadow-2xl shadow-indigo-600/50 animate-pulse">
                      <svg className="w-12 h-12 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
                   </div>
                </div>
             </div>
             <div className="space-y-6">
               <h3 className="text-5xl font-black text-white tracking-tighter max-w-2xl mx-auto leading-tight">{loadingMessage}</h3>
               <p className="text-slate-500 text-xl font-medium tracking-wide uppercase italic">Processing logic for {selectedPersona} audience...</p>
             </div>
          </div>
        )}

        {appState === AppState.SELECTING_FEATURES && analysis && (
          <div className="max-w-6xl mx-auto space-y-12 animate-in fade-in slide-in-from-bottom-8 duration-500">
            <div className="space-y-4 text-center">
              <h2 className="text-5xl font-black text-white tracking-tight">Select a Workflow Strategy</h2>
              <p className="text-slate-400 text-xl">We detected {analysis.suggestedFlows.length} complete user journeys in your code. Pick one to generate a focused demo.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {analysis.suggestedFlows.map(flow => (
                <button
                  key={flow.id}
                  onClick={() => handleGenerateTour(flow.id)}
                  className="group relative flex flex-col text-left p-8 bg-slate-900 border border-slate-800 rounded-[40px] hover:border-indigo-500 hover:bg-slate-800/80 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-indigo-500/20"
                >
                  <div className="flex items-start justify-between mb-6">
                    <div className="p-4 bg-indigo-500/10 rounded-2xl text-indigo-400">
                      <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
                    </div>
                    <span className="text-xs font-bold uppercase tracking-widest text-slate-500 bg-slate-800 px-3 py-1 rounded-full">{flow.technicalSteps.length} Steps</span>
                  </div>
                  
                  <h3 className="text-3xl font-black text-white mb-3 group-hover:text-indigo-400 transition-colors">{flow.title}</h3>
                  <p className="text-slate-400 text-lg mb-6 leading-relaxed">{flow.description}</p>
                  
                  <div className="mt-auto space-y-4">
                     <div className="p-4 bg-emerald-500/5 border border-emerald-500/20 rounded-2xl">
                        <p className="text-xs uppercase font-bold text-emerald-500 mb-1">Commercial Value</p>
                        <p className="text-emerald-100 text-sm font-medium">{flow.commercialValue}</p>
                     </div>
                     <div className="flex flex-wrap gap-2">
                        {flow.technicalSteps.slice(0, 3).map((step, i) => (
                           <span key={i} className="text-xs font-medium text-slate-500 bg-slate-800 px-2 py-1 rounded-md border border-slate-700">{step}</span>
                        ))}
                        {flow.technicalSteps.length > 3 && <span className="text-xs font-medium text-slate-500 px-2 py-1">+{flow.technicalSteps.length - 3} more</span>}
                     </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {appState === AppState.PRESENTING && analysis && analysis.slides && (
          <div className="max-w-6xl mx-auto space-y-8 animate-in zoom-in fade-in duration-1000">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <h2 className="text-4xl font-black text-white tracking-tight">{analysis.slides[currentSlideIndex].title}</h2>
                <div className="flex items-center gap-4">
                   <div className="flex items-center gap-2 px-3 py-1 bg-indigo-500/10 border border-indigo-500/20 rounded-full">
                      <span className="w-2 h-2 bg-indigo-500 rounded-full animate-pulse" />
                      <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest">{selectedPersona} Mode</span>
                   </div>
                   <div className="flex items-center gap-2 px-3 py-1 bg-indigo-500/10 border border-indigo-500/20 rounded-full">
                      <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest">Voice: {selectedVoice}</span>
                   </div>
                   <span className="text-slate-500 font-bold uppercase tracking-widest text-[10px]">{analysis.name} &middot; {selectedLanguage}</span>
                </div>
              </div>
              <div className="flex gap-4">
                <button onClick={() => { const idx = Math.max(0, currentSlideIndex-1); setCurrentSlideIndex(idx); playSlideAudio(analysis.slides![idx]); }} className="p-5 bg-slate-900 border border-slate-800 rounded-[24px] hover:bg-slate-800 disabled:opacity-20 transition-all hover:scale-105 active:scale-95" disabled={currentSlideIndex === 0}>
                   <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M15 19l-7-7 7-7" /></svg>
                </button>
                <button onClick={() => { const idx = Math.min(analysis.slides!.length-1, currentSlideIndex+1); setCurrentSlideIndex(idx); playSlideAudio(analysis.slides![idx]); }} className="p-5 bg-slate-900 border border-slate-800 rounded-[24px] hover:bg-slate-800 disabled:opacity-20 transition-all hover:scale-105 active:scale-95" disabled={currentSlideIndex === analysis.slides.length - 1}>
                   <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M9 5l7 7-7 7" /></svg>
                </button>
              </div>
            </div>

            <div className="relative group rounded-[56px] overflow-hidden border border-slate-800 bg-slate-950 shadow-3xl ring-1 ring-white/10 aspect-video bg-slate-900 flex items-center justify-center">
              {analysis.slides[currentSlideIndex].imageUri ? (
                <img 
                  src={analysis.slides[currentSlideIndex].imageUri} 
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" 
                  alt={analysis.slides[currentSlideIndex].title}
                />
              ) : (
                <div className="w-20 h-20 border-4 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin" />
              )}
              
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-slate-950/20 pointer-events-none opacity-80" />
              
              <div className="absolute bottom-0 left-0 right-0 p-12 backdrop-blur-2xl bg-slate-950/40 border-t border-white/5">
                <div className="flex items-center gap-10 max-w-5xl mx-auto">
                  <button onClick={() => playSlideAudio(analysis.slides![currentSlideIndex])} className={`w-24 h-24 rounded-full bg-indigo-600 flex items-center justify-center shrink-0 shadow-2xl transition-all ${isAudioPlaying ? 'animate-pulse ring-[12px] ring-indigo-500/20 scale-110' : 'hover:scale-110 active:scale-90'}`}>
                    {isAudioPlaying ? (
                       <svg className="w-12 h-12 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
                    ) : (
                       <svg className="w-12 h-12 text-white ml-2" fill="currentColor" viewBox="0 0 20 20"><path d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" /></svg>
                    )}
                  </button>
                  <p className="text-4xl font-black text-white italic leading-tight tracking-tight drop-shadow-2xl">"{analysis.slides[currentSlideIndex].script}"</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-6 px-12">
              {analysis.slides.map((_, i) => (
                <button 
                  key={i} 
                  onClick={() => { setCurrentSlideIndex(i); playSlideAudio(analysis.slides![i]); }}
                  className="group flex flex-col gap-3 focus:outline-none"
                >
                  <div className={`h-2 rounded-full transition-all duration-700 ${i <= currentSlideIndex ? 'bg-indigo-600 w-full shadow-[0_0_20px_rgba(79,70,229,0.6)]' : 'bg-slate-800 w-1/3 group-hover:w-1/2'}`} />
                  <span className={`text-[10px] font-black uppercase tracking-widest ${i === currentSlideIndex ? 'text-indigo-400' : 'text-slate-600'}`}>Step {i+1}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      {error && (
        <div className="fixed bottom-8 right-8 p-6 bg-red-900/90 border border-red-500/50 text-white rounded-[32px] shadow-3xl animate-in slide-in-from-right-8 duration-500 z-[100] flex items-center gap-4 backdrop-blur-xl">
          <div className="w-10 h-10 bg-red-500 rounded-full flex items-center justify-center shrink-0">
             <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
          </div>
          <div className="pr-4">
             <p className="text-xs uppercase font-black tracking-widest text-red-200 mb-1">Error Encountered</p>
             <p className="font-bold text-lg">{error}</p>
          </div>
          <button onClick={() => setError('')} className="bg-white/10 hover:bg-white/20 p-2 rounded-full transition-colors">×</button>
        </div>
      )}
    </div>
  );
};

export default App;
