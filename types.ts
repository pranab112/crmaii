
export interface PresentationSlide {
  title: string;
  script: string;
  imagePrompt: string;
  imageUri?: string;
  audioBuffer?: AudioBuffer;
}

export interface DetectedFlow {
  id: string;
  title: string;
  description: string;
  technicalSteps: string[];
  commercialValue: string;
}

export interface CRMAnalysis {
  name: string;
  description: string;
  techStack: string[];
  suggestedFlows: DetectedFlow[];
  slides?: PresentationSlide[];
}

export enum AppState {
  IDLE = 'IDLE',
  SELECTING_LANGUAGE = 'SELECTING_LANGUAGE',
  SELECTING_PERSONA = 'SELECTING_PERSONA',
  ANALYZING_FEATURES = 'ANALYZING_FEATURES',
  SELECTING_FEATURES = 'SELECTING_FEATURES',
  GENERATING_STORYBOARD = 'GENERATING_STORYBOARD',
  GENERATING_ASSETS = 'GENERATING_ASSETS',
  PRESENTING = 'PRESENTING',
  ERROR = 'ERROR'
}

export type SupportedLanguage = 'English' | 'Spanish' | 'French' | 'German' | 'Chinese' | 'Japanese' | 'Portuguese' | 'Italian' | 'Hindi' | 'Nepali';

export type UserPersona = 'Sales' | 'Technical' | 'Investor' | 'Onboarding';

export type VoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Aoede';
