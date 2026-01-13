
import React from 'react';

interface ApiKeySelectionProps {
  onKeySelected: () => void;
}

export const ApiKeySelection: React.FC<ApiKeySelectionProps> = ({ onKeySelected }) => {
  const handleOpenKeySelector = async () => {
    try {
      await window.aistudio.openSelectKey();
      onKeySelected();
    } catch (error) {
      console.error("Failed to select key:", error);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center p-8 bg-slate-800 rounded-2xl border border-slate-700 shadow-2xl max-w-md mx-auto">
      <div className="mb-6 text-center">
        <h2 className="text-2xl font-bold mb-2 text-white">Unlock Visual Generation</h2>
        <p className="text-slate-400 text-sm">
          To generate high-fidelity CRM visuals and narration, you must select a paid API key from your Google Cloud Project.
        </p>
      </div>
      
      <div className="bg-slate-900 p-4 rounded-lg mb-6 border border-blue-500/30">
        <p className="text-xs text-blue-300 mb-2">💡 Note for Users:</p>
        <p className="text-xs text-slate-400">
          Ensure your project has billing enabled. Visit <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" className="underline hover:text-blue-400">billing documentation</a> for more info.
        </p>
      </div>

      <button
        onClick={handleOpenKeySelector}
        className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-6 rounded-xl transition-all flex items-center justify-center gap-2 group"
      >
        <span>Select API Key</span>
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
        </svg>
      </button>
    </div>
  );
};
