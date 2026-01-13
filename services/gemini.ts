
import { GoogleGenAI, Type, Modality } from "@google/genai";
import { CRMAnalysis, PresentationSlide, SupportedLanguage, DetectedFlow, UserPersona } from "../types";

function decodeBase64(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

export const detectProjectFeatures = async (code: string, language: SupportedLanguage, userContext: string): Promise<CRMAnalysis> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  // Advanced analysis: Look for patterns, not just files.
  const response = await ai.models.generateContent({
    model: 'gemini-3-pro-preview',
    contents: `Analyze this CRM codebase deeply. 
    
    USER PROVIDED CONTEXT (Crucial System Details):
    "${userContext}"
    
    INSTRUCTIONS:
    1. Identify the Tech Stack (e.g., React, Django, PostgreSQL).
    2. Analyze the connections between controllers, models, and views to find 4 distinct, complete "User Flows" or "Business Strategies".
       - Prioritize flows mentioned in the USER PROVIDED CONTEXT if applicable.
       - Example: If you see 'Leads' and 'Contracts', suggest a "Lead-to-Cash Journey".
       - Example: If you see 'Tickets' and 'Chat', suggest "Customer Support Resolution".
    3. For each flow, explicitly state its "Commercial Value" for sales teams.
    4. Respond in ${language}.

    Return JSON:
    {
      "name": "System Name",
      "description": "High-level system purpose",
      "techStack": ["React", "Node", etc],
      "suggestedFlows": [
        { 
          "id": "flow_1", 
          "title": "Compelling Flow Title", 
          "description": "What happens in this flow?",
          "technicalSteps": ["Login", "Dashboard", "Create Lead", "Close Deal"],
          "commercialValue": "Why this makes money or saves time."
        }
      ]
    }

    Source Code Sample:
    ${code}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          description: { type: Type.STRING },
          techStack: { type: Type.ARRAY, items: { type: Type.STRING } },
          suggestedFlows: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                technicalSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
                commercialValue: { type: Type.STRING }
              },
              required: ["id", "title", "description", "technicalSteps", "commercialValue"]
            }
          }
        },
        required: ["name", "description", "techStack", "suggestedFlows"]
      }
    }
  });

  const text = response.text?.trim();
  if (!text) throw new Error("No analysis received.");
  return JSON.parse(text);
};

export const generateStoryboard = async (
  code: string, 
  flow: DetectedFlow,
  techStack: string[],
  language: SupportedLanguage,
  persona: UserPersona
): Promise<PresentationSlide[]> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  // Highly specific persona instructions
  const personaInstruction = {
    Sales: "Act as a top-tier Enterprise Sales Executive. Your goal is to crush the quota. Every sentence must sell value, efficiency, or revenue growth. No fluff. Be accurate about the business impact.",
    Technical: "Act as a Senior Software Architect. Explain the data flow, security patterns (AuthZ/AuthN), and database interactions. Use precise terminology found in the stack.",
    Investor: "Act as a VC Partner. Focus on scalability, market differentiation, and the 'Moat' created by this technology.",
    Onboarding: "Act as a Customer Success Coach. Be patient, encouraging, and clear. Focus on 'How to achieve X' steps."
  }[persona];

  const designStyle = techStack.length > 0 ? `Style matching ${techStack.join(' and ')} application` : "Modern Enterprise SaaS Style";

  const response = await ai.models.generateContent({
    model: 'gemini-3-pro-preview',
    contents: `Create a cinematic 5-slide visual storyboard for this specific CRM Flow: "${flow.title}".
    
    CONTEXT:
    - Tech Stack: ${techStack.join(', ')}
    - Commercial Value: ${flow.commercialValue}
    - Key Steps: ${flow.technicalSteps.join(' -> ')}
    
    AUDIENCE GOAL: ${personaInstruction}
    
    OUTPUT LANGUAGE: ${language}
    
    Generate 5 slides. For each slide:
    1. Title.
    2. Script (Narration): Max 35 words. Must match the persona perfectly.
    3. Image Prompt: Detailed description for a ${designStyle} dashboard. Mention specific UI elements (charts, kanban boards, code editors) relevant to the step.

    Source Context:
    ${code}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          slides: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                script: { type: Type.STRING },
                imagePrompt: { type: Type.STRING }
              },
              required: ["title", "script", "imagePrompt"]
            }
          }
        },
        required: ["slides"]
      }
    }
  });

  const text = response.text?.trim();
  if (!text) throw new Error("Storyboard generation failed.");
  return JSON.parse(text).slides;
};

export const generateSlideImage = async (prompt: string): Promise<string> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const response = await ai.models.generateContent({
    model: 'gemini-3-pro-image-preview',
    contents: {
      parts: [{ text: `High-fidelity professional CRM application screenshot, ${prompt}, 4k resolution, highly detailed UI components, photorealistic rendering.` }]
    },
    config: {
      imageConfig: { 
        aspectRatio: "16:9",
        imageSize: "1K"
      }
    }
  });

  for (const part of response.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      return `data:image/png;base64,${part.inlineData.data}`;
    }
  }
  throw new Error("Failed to generate image.");
};

export const generateSlideAudio = async (script: string, audioCtx: AudioContext, voiceName: string): Promise<AudioBuffer> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash-preview-tts",
    contents: [{ parts: [{ text: script }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) throw new Error("Failed to generate audio.");

  return await decodeAudioData(
    decodeBase64(base64Audio),
    audioCtx,
    24000,
    1,
  );
};
