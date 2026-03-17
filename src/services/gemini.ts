import { GoogleGenAI, Type } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;

export async function processShiftLog(transcript: string) {
  if (!apiKey) {
    throw new Error("Gemini API Key is missing. Please configure it in the Secrets panel.");
  }

  const ai = new GoogleGenAI({ apiKey });
  
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `Analyze the following industrial shift transcript and extract structured information.
    
    Transcript: "${transcript}"
    
    Classify the severity_level based on these criteria:
    - Low: Routine operations, minor observations, no impact on production or safety.
    - Medium: Minor equipment issues, non-critical delays, routine maintenance required.
    - High: Significant equipment failure, production slowdown, safety near-misses, urgent maintenance needed.
    - Critical: Major safety incident, total production halt, environmental hazard, immediate emergency response required.
    
    Return the data in the following JSON format:
    {
      "shift_summary": "A concise 1-sentence summary",
      "structured_log": {
        "issues": ["List of problems encountered"],
        "actions": ["Actions taken during shift"],
        "pending": ["Tasks left for the next shift"]
      },
      "smart_routing": {
        "maintenance": boolean,
        "inventory": boolean,
        "management": boolean,
        "next_shift": boolean
      },
      "severity_level": "Low" | "Medium" | "High" | "Critical",
      "tags": ["relevant", "keywords"]
    }`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          shift_summary: { type: Type.STRING },
          structured_log: {
            type: Type.OBJECT,
            properties: {
              issues: { type: Type.ARRAY, items: { type: Type.STRING } },
              actions: { type: Type.ARRAY, items: { type: Type.STRING } },
              pending: { type: Type.ARRAY, items: { type: Type.STRING } }
            }
          },
          smart_routing: {
            type: Type.OBJECT,
            properties: {
              maintenance: { type: Type.BOOLEAN },
              inventory: { type: Type.BOOLEAN },
              management: { type: Type.BOOLEAN },
              next_shift: { type: Type.BOOLEAN }
            }
          },
          severity_level: { type: Type.STRING },
          tags: { type: Type.ARRAY, items: { type: Type.STRING } }
        },
        required: ["shift_summary", "structured_log", "smart_routing", "severity_level", "tags"]
      }
    }
  });

  try {
    return JSON.parse(response.text);
  } catch (e) {
    console.error("Failed to parse AI response:", response.text);
    throw new Error("AI failed to structure the log correctly.");
  }
}

export async function queryShiftLogs(logs: any[], question: string) {
  if (!apiKey) {
    throw new Error("Gemini API Key is missing.");
  }

  const ai = new GoogleGenAI({ apiKey });
  
  const context = logs.map(log => ({
    timestamp: log.timestamp,
    operator: log.senderName,
    summary: log.aiStructuredData.shift_summary,
    issues: log.aiStructuredData.structured_log.issues,
    actions: log.aiStructuredData.structured_log.actions,
    pending: log.aiStructuredData.structured_log.pending,
    tags: log.aiStructuredData.tags
  }));

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `You are VoxLog AI, an industrial operations assistant. 
    Based on the following shift log history, answer the manager's question accurately.
    
    Context Logs: ${JSON.stringify(context)}
    
    Manager Question: "${question}"
    
    Provide a concise, professional answer. If the information is not in the logs, state that clearly.`,
  });

  return response.text;
}
