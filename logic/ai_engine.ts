
import { GoogleGenAI, Type } from "@google/genai";
import { MediaInsight } from "../definitions";

/**
 * Initializes the GenAI client using the environment-provided API key.
 */
const getClient = () => new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Robustly extracts and parses JSON from the model response.
 * Uses structured output config where possible, but handles edge cases.
 */
const extractInsightData = (text: string): MediaInsight => {
  // Strip markdown markers if the model ignored the system instruction
  const cleanJson = text.replace(/```(?:json)?/g, "").trim();
  
  try {
    const parsed = JSON.parse(cleanJson);
    
    // Normalize the data to prevent UI crashes if fields are missing
    return {
      verified_facts: Array.isArray(parsed.verified_facts) ? parsed.verified_facts : [],
      publications: Array.isArray(parsed.publications) ? parsed.publications.map((pub: any) => ({
        publisher: pub.publisher || "Unknown",
        source_url: pub.source_url || "",
        political_alignment: pub.political_alignment || "unclear",
        narratives: Array.isArray(pub.narratives) ? pub.narratives.map((nar: any) => ({
          fact_id: nar.fact_id || 0,
          framing_narrative: nar.framing_narrative || "",
          pivotal_terms: Array.isArray(nar.pivotal_terms) ? nar.pivotal_terms : []
        })) : []
      })) : [],
      synthesis: {
        consensus_points: Array.isArray(parsed.synthesis?.consensus_points) ? parsed.synthesis.consensus_points : [],
        divergent_perspectives: Array.isArray(parsed.synthesis?.divergent_perspectives) ? parsed.synthesis.divergent_perspectives : [],
        analytical_meta_notes: Array.isArray(parsed.synthesis?.analytical_meta_notes) ? parsed.synthesis.analytical_meta_notes : []
      }
    };
  } catch (err) {
    console.error("Critical Parsing Error. Raw payload:", text);
    throw new Error("The analysis engine provided an unreadable data format. Please refine your URLs and try again.");
  }
};

/**
 * Defines the strict schema for the MediaInsight response to prevent parsing errors.
 */
const InsightSchema = {
  type: Type.OBJECT,
  properties: {
    verified_facts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          index: { type: Type.INTEGER, description: "The unique identifier for the fact." },
          content: { type: Type.STRING, description: "The objective statement of fact." }
        },
        required: ["index", "content"]
      }
    },
    publications: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          publisher: { type: Type.STRING },
          source_url: { type: Type.STRING },
          political_alignment: { type: Type.STRING },
          narratives: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                fact_id: { type: Type.INTEGER },
                framing_narrative: { type: Type.STRING },
                pivotal_terms: { type: Type.ARRAY, items: { type: Type.STRING } }
              },
              required: ["fact_id", "framing_narrative", "pivotal_terms"]
            }
          }
        },
        required: ["publisher", "source_url", "political_alignment", "narratives"]
      }
    },
    synthesis: {
      type: Type.OBJECT,
      properties: {
        consensus_points: { type: Type.ARRAY, items: { type: Type.STRING } },
        divergent_perspectives: { type: Type.ARRAY, items: { type: Type.STRING } },
        analytical_meta_notes: { type: Type.ARRAY, items: { type: Type.STRING } }
      },
      required: ["consensus_points", "divergent_perspectives", "analytical_meta_notes"]
    }
  },
  required: ["verified_facts", "publications", "synthesis"]
};

/**
 * Helper to detect if an error is a retryable 429 rate-limit error.
 */
const isRateLimitError = (error: any): boolean => {
  if (error?.status === 429) return true;
  if (error?.code === 429) return true;
  if (error?.httpStatusCode === 429) return true;
  const msg = (error?.message || '').toLowerCase();
  return msg.includes('429') || msg.includes('rate limit') || msg.includes('quota') || msg.includes('resource exhausted');
};

/**
 * Delays execution for the specified number of milliseconds.
 */
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Performs an audit of news coverage across multiple URLs.
 * Includes automatic retry with exponential backoff for rate-limit (429) errors.
 */
export const performCoverageAudit = async (articleUrls: string[]): Promise<{ report: MediaInsight; citations: any[] }> => {
  if (!articleUrls || articleUrls.length === 0) {
    throw new Error("At least one news URL is required for analysis.");
  }

  const ai = getClient();
  
  const systemInstruction = `You are a world-class forensic media auditor.
Your objective is to ingest multiple news reports on the same event and deconstruct them into objective facts versus editorial framing.
You MUST respond with ONLY valid JSON — no markdown, no code fences, no commentary before or after.
Use Google Search grounding to verify claims if the provided content is ambiguous.

You MUST use this EXACT JSON schema:
{
  "verified_facts": [
    { "index": 1, "content": "An objective factual statement" }
  ],
  "publications": [
    {
      "publisher": "Outlet Name",
      "source_url": "https://...",
      "political_alignment": "center | left | right | center-left | center-right | unclear",
      "narratives": [
        {
          "fact_id": 1,
          "framing_narrative": "How this outlet frames or spins the fact",
          "pivotal_terms": ["loaded word 1", "loaded word 2"]
        }
      ]
    }
  ],
  "synthesis": {
    "consensus_points": ["Point all outlets agree on"],
    "divergent_perspectives": ["Where outlets diverge"],
    "analytical_meta_notes": ["Meta observations about coverage patterns"]
  }
}

Rules:
- "verified_facts" must contain at least 3 objective facts. Each "index" must be a unique integer starting at 1.
- Each publication must reference facts by "fact_id" matching a "verified_facts" index.
- "pivotal_terms" must list specific loaded words or phrases used by that outlet.
- "synthesis" arrays must each contain at least 2 items.
- Do NOT wrap the JSON in markdown code blocks.`;

  const userPrompt = `Audit the following news articles:
${articleUrls.map(url => `- ${url}`).join("\n")}

Analyze each article and return the JSON response matching the schema provided in your instructions. Focus on:
1. Identifying the core atomic facts common to all reports.
2. Mapping how each specific outlet uses framing or rhetorical devices to interpret those facts.
3. Synthesizing the high-level landscape of the coverage.`;

  const MAX_RETRIES = 3;
  const BASE_DELAY_MS = 2000;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      // Phase 1: Get structured analysis WITH responseSchema (guarantees complete JSON)
      // Note: googleSearch is incompatible with responseSchema, so we use it separately
      const analysisResult = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: InsightSchema,
          temperature: 0.1,
        },
      });

      const responseText = analysisResult.text;
      if (!responseText) {
        throw new Error("The AI model returned an empty response. This may be due to safety filters or connectivity issues.");
      }

      const report = extractInsightData(responseText);
      
      // Validate that we have meaningful data
      if (report.verified_facts.length === 0 && report.publications.length === 0) {
        console.warn(`Attempt ${attempt + 1}: Model returned empty facts/publications. Retrying...`);
        if (attempt < MAX_RETRIES) {
          await delay(BASE_DELAY_MS);
          continue;
        }
      }

      // Phase 2: Get grounding citations via Google Search (best-effort, don't fail on this)
      let citations: any[] = [];
      try {
        const groundingResult = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: [{ role: "user", parts: [{ text: `Verify the key claims in these articles: ${articleUrls.join(", ")}` }] }],
          config: {
            tools: [{ googleSearch: {} }],
            temperature: 0.1,
          },
        });
        citations = groundingResult.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      } catch (groundingError) {
        console.warn("Grounding search failed (non-critical):", groundingError);
      }

      return { report, citations };
    } catch (error: any) {
      console.error(`AI Audit Error (attempt ${attempt + 1}/${MAX_RETRIES + 1}):`, error);

      // Retry on rate-limit errors with exponential backoff
      if (isRateLimitError(error) && attempt < MAX_RETRIES) {
        const waitMs = BASE_DELAY_MS * Math.pow(2, attempt);
        console.log(`Rate limited. Retrying in ${waitMs / 1000}s...`);
        await delay(waitMs);
        continue;
      }

      // Final failure — provide a user-friendly message
      let errorMessage = error.message || "An unexpected error occurred during analysis.";
      if (error.message?.includes("JSON")) {
        errorMessage = "The analysis failed due to a data formatting error. Please try again with different URLs.";
      } else if (isRateLimitError(error)) {
        errorMessage = "The service is currently rate-limited even after retrying. Please wait a minute and try again.";
      }
      
      throw new Error(errorMessage);
    }
  }

  throw new Error("Analysis failed after multiple attempts. Please try again later.");
};
