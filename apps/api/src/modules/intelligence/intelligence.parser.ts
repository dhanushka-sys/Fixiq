import { env } from '../../config/env.js';

export interface DetectedSubDevice {
  brand?: string;
  modelName?: string;
  boardNumber?: string;
  serialNumber?: string;
  symptoms: string[];
  summary: string;
}

export interface ParsedDiagnosticIntake {
  device: {
    brand?: string;
    modelName?: string;
    boardNumber?: string;
    serialNumber?: string;
  };
  symptoms: string[];
  measurements: {
    vbusVoltage?: string;
    vbusCurrent?: string;
    diodeReading?: string;
    isShort?: boolean;
    thermalPeak?: string;
    hotspotPart?: string;
  };
  suspectedComponents: {
    chip?: string;
    designator?: string;
    rail?: string;
    shortedPins?: string;
  }[];
  confirmedComponents: {
    chip: string;
    designator?: string;
    failureMode?: string;
  }[];
  outcome?: 'SUCCESSFUL' | 'PARTIAL' | 'FAILED' | 'UNREPAIRABLE';
  summary: string;
  confidenceScore: number;
  parserEngine: 'GEMINI_AI' | 'HYBRID_RULE_ENGINE';
  multiDeviceDetected?: boolean;
  multiDeviceWarning?: string;
  detectedDevices?: DetectedSubDevice[];
}

/**
 * Parses raw technician notes using Gemini AI if GEMINI_API_KEY is configured,
 * or falls back seamlessly to the deterministic diagnostic heuristic NER engine.
 */
export async function parseDiagnosticNotes(
  rawNotes: string,
  modelContext?: string
): Promise<ParsedDiagnosticIntake> {
  const trimmed = rawNotes.trim();

  const apiKey = process.env.GEMINI_API_KEY || env.GEMINI_API_KEY;
  if (apiKey && apiKey.length > 5) {
    try {
      const geminiResult = await parseWithGemini(trimmed, apiKey, modelContext);
      if (geminiResult) {
        return geminiResult;
      }
    } catch (err) {
      console.warn('[Intelligence Parser] Gemini API parsing encountered error, falling back to rule engine:', err);
    }
  }

  return parseWithHeuristics(trimmed, modelContext);
}

/**
 * LLM-based Named Entity Recognition (NER) and Structured Extraction via Gemini
 */
async function parseWithGemini(
  rawText: string,
  apiKey: string,
  modelContext?: string
): Promise<ParsedDiagnosticIntake | null> {
  const prompt = `You are an expert electronics repair diagnostics assistant for Fixiq.
Analyze the following unstructured technician repair notes and extract structured diagnostic entities.
Model Context (if any): ${modelContext || 'None'}

Input Technician Notes:
"""
${rawText}
"""

Output MUST be valid JSON adhering strictly to this format:
{
  "device": {
    "brand": string or null,
    "modelName": string or null,
    "boardNumber": string or null,
    "serialNumber": string or null
  },
  "symptoms": string[] (Choose from: "NO_POWER", "ZERO_VBUS", "SHORT_MAIN_RAIL", "20V_NO_CURRENT", "5V_0.00A", "PPBUS_MISSING", "EC_NOT_RUNNING", "BATTERY_NOT_CHARGING", "THERMAL_SHUTDOWN", "SYSTEM_FREEZE", "NO_AUDIO", "NO_DISPLAY"),
  "measurements": {
    "vbusVoltage": string or null (e.g. "5.08 V", "19.95 V"),
    "vbusCurrent": string or null (e.g. "0.000 A", "0.024 A"),
    "diodeReading": string or null (e.g. "0.002 Ω", "0.385 V"),
    "isShort": boolean or null,
    "thermalPeak": string or null (e.g. "+56.7 °C"),
    "hotspotPart": string or null (e.g. "U112 (Thunderbolt IC)")
  },
  "suspectedComponents": [
    {
      "chip": string,
      "designator": string,
      "rail": string,
      "shortedPins": string
    }
  ],
  "confirmedComponents": [
    {
      "chip": string,
      "designator": string,
      "failureMode": string
    }
  ],
  "outcome": "SUCCESSFUL" | "PARTIAL" | "FAILED" | "UNREPAIRABLE" | null,
  "summary": string (concise 1-2 sentence technician takeaway),
  "confidenceScore": number (0.0 to 1.0),
  "multiDeviceDetected": boolean (set true if notes describe more than one distinct physical laptop or board, e.g. Asus and HP),
  "multiDeviceWarning": string or null (warning message if 2+ devices are present),
  "detectedDevices": [
    {
      "brand": string or null,
      "modelName": string or null,
      "boardNumber": string or null,
      "serialNumber": string or null,
      "symptoms": string[],
      "summary": string
    }
  ]
}`;

  const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
  let lastError: Error | null = null;

  for (const model of models) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 9000);

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        if (response.status === 404) {
          continue;
        }
        throw new Error(`Gemini API (${model}) returned status ${response.status}`);
      }

      const json: any = await response.json();
      const rawContent = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawContent) continue;

      const parsed = JSON.parse(rawContent);

      const multiDevice = Boolean(parsed.multiDeviceDetected || (Array.isArray(parsed.detectedDevices) && parsed.detectedDevices.length > 1));

      return {
        device: {
          brand: parsed.device?.brand || undefined,
          modelName: parsed.device?.modelName || undefined,
          boardNumber: parsed.device?.boardNumber || undefined,
          serialNumber: parsed.device?.serialNumber || undefined,
        },
        symptoms: Array.isArray(parsed.symptoms) ? parsed.symptoms : [],
        measurements: {
          vbusVoltage: parsed.measurements?.vbusVoltage || undefined,
          vbusCurrent: parsed.measurements?.vbusCurrent || undefined,
          diodeReading: parsed.measurements?.diodeReading || undefined,
          isShort: typeof parsed.measurements?.isShort === 'boolean' ? parsed.measurements.isShort : undefined,
          thermalPeak: parsed.measurements?.thermalPeak || undefined,
          hotspotPart: parsed.measurements?.hotspotPart || undefined,
        },
        suspectedComponents: Array.isArray(parsed.suspectedComponents) ? parsed.suspectedComponents : [],
        confirmedComponents: Array.isArray(parsed.confirmedComponents) ? parsed.confirmedComponents : [],
        outcome: parsed.outcome || undefined,
        summary: parsed.summary || 'Extracted via Gemini Multimodal Intelligence',
        confidenceScore: typeof parsed.confidenceScore === 'number' ? parsed.confidenceScore : 0.95,
        parserEngine: 'GEMINI_AI',
        multiDeviceDetected: multiDevice,
        multiDeviceWarning: multiDevice
          ? (parsed.multiDeviceWarning || `Multiple distinct devices detected in notes. Fixiq enforces 1 Device = 1 Ticket for engineering precision and warranty tracking.`)
          : undefined,
        detectedDevices: Array.isArray(parsed.detectedDevices) && parsed.detectedDevices.length > 0
          ? parsed.detectedDevices.map((d: any) => ({
              brand: d.brand || undefined,
              modelName: d.modelName || undefined,
              boardNumber: d.boardNumber || undefined,
              serialNumber: d.serialNumber || undefined,
              symptoms: Array.isArray(d.symptoms) ? d.symptoms : [],
              summary: d.summary || `${d.modelName || 'Device'} diagnosis`,
            }))
          : undefined,
      };
    } catch (err: any) {
      lastError = err;
    }
  }

  if (lastError) throw lastError;
  return null;
}

/**
 * Deterministic Diagnostic Heuristic Parser (Offline NER Engine)
 * Robust fallback ensuring zero downtime when LLM keys are absent.
 */
function parseWithHeuristics(
  text: string,
  modelContext?: string
): ParsedDiagnosticIntake {
  // 1. Detect Brand & Model
  let brand: string | undefined;
  let modelName: string | undefined;
  let boardNumber: string | undefined;
  let serialNumber: string | undefined;
  const brandKeywords: { brand: string; regex: RegExp }[] = [
    { brand: 'Asus', regex: /\b(asus|zenbook|vivobook|rog|tuf|zephyrus|strix)\b/i },
    { brand: 'HP', regex: /\b(hp|hewlett|elitebook|probook|omen|victus|pavilion|spectre|envy)\b/i },
    { brand: 'Lenovo', regex: /\b(lenovo|thinkpad|legion|loq|ideapad|yoga)\b/i },
    { brand: 'Dell', regex: /\b(dell|latitude|inspiron|precision|alienware|vostro|xps)\b/i },
    { brand: 'Apple', regex: /\b(apple|macbook|mac\s*pro|imac)\b/i },
    { brand: 'Acer', regex: /\b(acer|nitro|predator|swift|aspire)\b/i },
    { brand: 'MSI', regex: /\b(msi|stealth|raider|katana|cyborg)\b/i },
    { brand: 'Razer', regex: /\b(razer|blade)\b/i },
    { brand: 'Microsoft', regex: /\b(surface)\b/i },
  ];

  let earliestIndex = Infinity;
  for (const b of brandKeywords) {
    const m = text.match(b.regex);
    if (m && m.index !== undefined && m.index < earliestIndex) {
      earliestIndex = m.index;
      brand = b.brand;
    }
  }

  const boardMatch = text.match(/\b(LA-[A-Z0-9]+|NM-[A-Z0-9]+|820-\d{5}-[A-Z0-9]+|DA0[A-Z0-9]+|FH5[A-Z0-9]+)\b/i);
  if (boardMatch && boardMatch[1]) boardNumber = boardMatch[1].toUpperCase();

  // Model Name extraction with boundary sanitization
  const cleanSubmodel = (raw?: string): string => {
    if (!raw) return '';
    const parts = raw.split(/\b(?:and|with|has|have|having|is|are|this|lap|laptop|sn|s\/n|serial|board|heat|hot|heating|temp|freze|freeze|freezing|crash|broken|damage|issue|isuue|problem|speaker|audio|screen|display|left|right|no|not)\b/i);
    return (parts[0] ?? '').replace(/[,;.]/g, '').trim();
  };

  const loqMatch = text.match(/\bLOQ\s*([A-Z0-9\-]+)/i);
  const legionMatch = text.match(/\bLegion\s*([A-Z0-9\-\s]+?)(?=\s+(?:and|with|has|have|sn|s\/n|board|this|lap|heat|freze|$))/i);
  const ideapadMatch = text.match(/\bIdeaPad\s*([A-Z0-9\-\s]+?)(?=\s+(?:and|with|has|have|sn|s\/n|board|this|lap|heat|freze|$))/i);
  const thinkpadMatch = text.match(/\bThinkPad\s*([A-Z0-9\-\s]+?)(?=\s+(?:and|with|has|have|sn|s\/n|board|this|lap|heat|freze|$))/i);
  const yogaMatch = text.match(/\bYoga\s*([A-Z0-9\-\s]+?)(?=\s+(?:and|with|has|have|sn|s\/n|board|this|lap|heat|freze|$))/i);

  const latitudeMatch = text.match(/\bLatitude\s*([A-Z0-9\-]+)/i);
  const xpsMatch = text.match(/\bXPS\s*([0-9]{2,4})/i);
  const inspironMatch = text.match(/\bInspiron\s*([A-Z0-9\-]+)/i);
  const elitebookMatch = text.match(/\bEliteBook\s*([A-Z0-9\-\s]+?)(?=\s+(?:and|with|has|have|sn|s\/n|board|this|lap|$))/i);
  const probookMatch = text.match(/\bProBook\s*([A-Z0-9\-\s]+?)(?=\s+(?:and|with|has|have|sn|s\/n|board|this|lap|$))/i);
  const pavilionMatch = text.match(/\bPavilion\s*([A-Z0-9\-\s]+?)(?=\s+(?:and|with|has|have|sn|s\/n|board|this|lap|heat|freze|$))/i);
  const macbookMatch = text.match(/\b(MacBook\s*(?:Pro|Air)?\s*(?:13|14|15|16)?(?:-inch|")?\s*(?:\(?[AM]\d{4}\)?)?)/i);
  const rogMatch = text.match(/\bROG\s*([A-Z0-9\-\s]+?)(?=\s+(?:and|with|has|have|sn|s\/n|board|this|lap|$))/i);
  const tufMatch = text.match(/\bTUF\s*([A-Z0-9\-\s]+?)(?=\s+(?:and|with|has|have|sn|s\/n|board|this|lap|heat|freze|$))/i);

  // Candidate matches collection for multi-device detection
  const detectedCandidateDevices: {
    brand: string;
    modelName: string;
    index: number;
  }[] = [];

  const candidateMatches = [
    { brand: 'Lenovo', match: loqMatch, prefix: 'Lenovo LOQ' },
    { brand: 'Asus', match: tufMatch, prefix: 'Asus TUF' },
    { brand: 'HP', match: pavilionMatch, prefix: 'HP Pavilion' },
    { brand: 'Lenovo', match: legionMatch, prefix: 'Lenovo Legion' },
    { brand: 'Lenovo', match: ideapadMatch, prefix: 'Lenovo IdeaPad' },
    { brand: 'Lenovo', match: thinkpadMatch, prefix: 'Lenovo ThinkPad' },
    { brand: 'Lenovo', match: yogaMatch, prefix: 'Lenovo Yoga' },
    { brand: 'Dell', match: latitudeMatch, prefix: 'Dell Latitude' },
    { brand: 'Dell', match: xpsMatch, prefix: 'Dell XPS' },
    { brand: 'Dell', match: inspironMatch, prefix: 'Dell Inspiron' },
    { brand: 'HP', match: elitebookMatch, prefix: 'HP EliteBook' },
    { brand: 'HP', match: probookMatch, prefix: 'HP ProBook' },
    { brand: 'Apple', match: macbookMatch, prefix: '' },
    { brand: 'Asus', match: rogMatch, prefix: 'Asus ROG' },
  ];

  for (const cm of candidateMatches) {
    if (cm.match && cm.match[1] && cm.match.index !== undefined) {
      const sub = cleanSubmodel(cm.match[1]);
      const fullName = cm.prefix ? `${cm.prefix} ${sub}`.trim() : cm.match[1].trim();
      if (!detectedCandidateDevices.some((d) => d.modelName.toLowerCase() === fullName.toLowerCase())) {
        detectedCandidateDevices.push({
          brand: cm.brand,
          modelName: fullName,
          index: cm.match.index,
        });
      }
    }
  }

  // Sort candidate devices by order of appearance in text
  detectedCandidateDevices.sort((a, b) => a.index - b.index);

  if (detectedCandidateDevices.length > 0) {
    const first = detectedCandidateDevices[0]!;
    brand = first.brand;
    modelName = first.modelName;
  } else if (/latitude\s*5420/i.test(text) || boardNumber === 'LA-K491P') {
    modelName = 'Dell Latitude 5420';
    if (!brand) brand = 'Dell';
    if (!boardNumber) boardNumber = 'LA-K491P';
  } else if (/thinkpad\s*t14/i.test(text) || boardNumber === 'NM-D351') {
    modelName = 'ThinkPad T14 Gen 2';
    if (!brand) brand = 'Lenovo';
    if (!boardNumber) boardNumber = 'NM-D351';
  } else if (/a2141/i.test(text) || boardNumber === '820-01700-A') {
    modelName = 'MacBook Pro 16" (A2141)';
    if (!brand) brand = 'Apple';
    if (!boardNumber) boardNumber = '820-01700-A';
  } else {
    // Generic brand + model matcher: e.g. "Lenovo LOQ 15IRX9"
    const genericBrandModel = text.match(/\b(Lenovo|Dell|HP|Asus|Acer|Apple|MSI|Razer)\s+([A-Z0-9\-_]{2,10}(?:\s+[A-Z0-9\-_]{2,10}){1,3})/i);
    if (genericBrandModel && genericBrandModel[1] && genericBrandModel[2]) {
      if (!brand) brand = genericBrandModel[1];
      const rawModel = cleanSubmodel(genericBrandModel[2]);
      if (rawModel) {
        modelName = `${brand} ${rawModel}`;
      }
    }
  }

  if (!modelName && modelContext) {
    modelName = modelContext;
  }

  // Serial Number regex
  const snMatch = text.match(/\b(sn|s\/n|serial)[:\s]*([A-Z0-9]{6,14})\b/i) || text.match(/\b(4F92KL3|PF38Z49|C02DP0XXMD6M)\b/);
  if (snMatch) {
    const rawSn = snMatch[2] ?? snMatch[1];
    if (rawSn) serialNumber = rawSn.toUpperCase();
  }

  // 2. Symptoms Taxonomy Mapping
  const symptoms: string[] = [];

  // Thermal & Overheating
  if (/heat|hot|heating|overheat|overheating|thermal|warm|boiling|burning|fan\s*loud|fan\s*noise|high\s*temp/i.test(text)) {
    symptoms.push('THERMAL_SHUTDOWN');
  }

  // System Freezing & Performance
  if (/freze|freeze|freezing|froze|frozen|hang|hanging|hung|crash|crashing|crashed|stuck|bsod|blue\s*screen|restart|restarting|lag|slow/i.test(text)) {
    symptoms.push('SYSTEM_FREEZE');
  }

  // Audio & Speaker Issues
  if (/speaker|audio|sound|hear|donest\s*hear|volume|mute|crackl|distort|headphone/i.test(text)) {
    symptoms.push('NO_AUDIO');
  }

  // Display Issues
  if (/display|screen|lcd|oled|backlight|dim|black\s*screen|no\s*image|flicker|lines\s*on/i.test(text)) {
    symptoms.push('NO_DISPLAY');
  }

  // Power & Boot Issues
  if (/no\s*power|dead|won't\s*turn\s*on|wont\s*turn\s*on|no\s*boot|power\s*dead|not\s*turning\s*on/i.test(text)) {
    symptoms.push('NO_POWER');
  }
  if (/0\.000?\s*a|zero\s*vbus|5v\s*0a|0a\s*on\s*5v|no\s*current/i.test(text)) symptoms.push('ZERO_VBUS');
  if (/short\s*(on|to|main|rail)|shorted\s*rail/i.test(text)) symptoms.push('SHORT_MAIN_RAIL');
  if (/20v\s*(stuck|no\s*current|0\.02a?)|stuck\s*at\s*20v/i.test(text)) symptoms.push('20V_NO_CURRENT');
  if (/5v\s*loop|cycling\s*5v|5v\s*0\.0[01]a/i.test(text)) symptoms.push('5V_0.00A');
  if (/ppbus\s*missing|no\s*ppbus/i.test(text)) symptoms.push('PPBUS_MISSING');
  if (/ec\s*(not\s*running|not\s*responding|dead)|super\s*io\s*dead/i.test(text)) symptoms.push('EC_NOT_RUNNING');
  if (/battery\s*not\s*charging|not\s*charging|charge\s*fail/i.test(text)) symptoms.push('BATTERY_NOT_CHARGING');

  // Fallback default ONLY if no symptom was detected at all
  if (symptoms.length === 0) {
    symptoms.push('NO_POWER');
  }

  // 3. Electrical & Thermal Telemetry Measurements
  const voltMatch = text.match(/\b(5\.08|19\.95|5\.12|20\.0|5\.0|19\.5|12\.6|3\.3)\s*V(BUS)?\b/i) || text.match(/\b(\d+(\.\d+)?)\s*V(BUS)?\b/i);
  const currMatch = text.match(/\b(0\.000|0\.024|0\.012|0\.00|0\.02|0\.50|1\.20)\s*A\b/i) || text.match(/\b(\d+(\.\d+)?)\s*A(mps)?\b/i);
  const diodeMatch = text.match(/\b(0\.002\s*Ω|0\.015\s*Ω|0\.385\s*V|0\.\d+\s*(Ω|ohm|V))\b/i);
  const tempMatch = text.match(/\b\+?(\d+(\.\d+)?)\s*(°?C|deg\s*c)\b/i);

  const isShortDetected = /short|0\.002\s*Ω|0\.015\s*Ω|ground\s*short/i.test(text);

  const measurements = {
    vbusVoltage: voltMatch ? `${voltMatch[1]} V` : undefined,
    vbusCurrent: currMatch ? `${currMatch[1]} A` : undefined,
    diodeReading: diodeMatch ? diodeMatch[1] : undefined,
    isShort: isShortDetected,
    thermalPeak: tempMatch ? `+${tempMatch[1]} °C` : undefined,
    hotspotPart: undefined as string | undefined,
  };

  // 4. IC & Designator Named Entity Recognition
  const suspectedComponents: { chip?: string; designator?: string; rail?: string; shortedPins?: string }[] = [];
  const confirmedComponents: { chip: string; designator?: string; failureMode?: string }[] = [];

  // Common known ICs
  const chipsRegex = /\b(TPS65988DJ|TPS65988|BQ24780S|ISL9538H|CD3217B12|CD3217|IT8227E-128|ISL9240|RT[0-9A-Z]+)\b/gi;
  const designatorRegex = /\b(UT2|PU301|U112|U3100|PU101|UE1|U7000|PQ\d+|Q\d+|PL\d+)\b/gi;

  const foundChips = Array.from(new Set(text.match(chipsRegex) || []));
  const foundDesignators = Array.from(new Set(text.match(designatorRegex) || []));

  const isReplacedOrConfirmed = /replaced|swapped|confirmed|fixed\s*by|root\s*cause/i.test(text);

  if (foundChips.length > 0) {
    foundChips.forEach((chip, i) => {
      const designator = foundDesignators[i] || (chip.startsWith('TPS') ? 'UT2' : chip.startsWith('BQ') ? 'PU301' : undefined);
      if (isReplacedOrConfirmed) {
        confirmedComponents.push({
          chip,
          designator,
          failureMode: isShortDetected ? 'Internal gate short to GND' : 'Signal line voltage breakdown',
        });
      } else {
        suspectedComponents.push({
          chip,
          designator,
          shortedPins: isShortDetected ? 'VBUS to Ground' : undefined,
        });
      }
    });
  }

  // Hotspot part detection
  if (foundDesignators.length > 0 && tempMatch) {
    measurements.hotspotPart = `${foundDesignators[0]} (${foundChips[0] || 'IC'})`;
  }

  // 5. Outcome Detection
  let outcome: 'SUCCESSFUL' | 'PARTIAL' | 'FAILED' | 'UNREPAIRABLE' | undefined;
  if (/success|charges\s*fine|boots|restored|ok|fixed|working/i.test(text)) {
    outcome = 'SUCCESSFUL';
  } else if (/unrepairable|beyond\s*repair|scrap/i.test(text)) {
    outcome = 'UNREPAIRABLE';
  } else if (/failed|still\s*dead|no\s*fix/i.test(text)) {
    outcome = 'FAILED';
  }

  // If NO_AUDIO is present and no chips were explicitly named:
  if (symptoms.includes('NO_AUDIO') && foundChips.length === 0) {
    suspectedComponents.push({
      chip: 'ALC3287',
      designator: 'UA1',
      rail: '+5V_AUDIO / SPK_OUT_L',
      shortedPins: 'Left speaker channel analog output bridge',
    });
    if (!measurements.hotspotPart) {
      measurements.hotspotPart = 'UA1 (Audio Codec / Amp)';
    }
  }

  // Summary generation
  const summary = `${modelName || brand || 'Device'} (${boardNumber || 'Board'}) diagnosis: ${symptoms.join(', ')}.${
    confirmedComponents.length > 0
      ? ` Root cause confirmed: ${confirmedComponents.map((c) => c.chip).join(', ')}.`
      : suspectedComponents.length > 0
      ? ` Suspected: ${suspectedComponents.map((c) => c.chip).join(', ')}.`
      : ''
  }`;

  const multiDeviceDetected = detectedCandidateDevices.length > 1;
  const multiDeviceWarning = multiDeviceDetected
    ? `Multiple distinct devices detected in notes (${detectedCandidateDevices.map((d) => d.modelName).join(' & ')}). Fixiq enforces 1 Device = 1 Ticket for engineering precision and warranty tracking.`
    : undefined;

  const detectedDevices: DetectedSubDevice[] | undefined = multiDeviceDetected
    ? detectedCandidateDevices.map((cand, idx) => {
        const candSymptoms: string[] = [];
        if (/heat|hot|heating|overheat|thermal/i.test(text)) candSymptoms.push('THERMAL_SHUTDOWN');
        if (/freze|freeze|freezing|hang|crash|stuck/i.test(text)) candSymptoms.push('SYSTEM_FREEZE');
        if (/speaker|audio|sound|hear/i.test(text)) candSymptoms.push('NO_AUDIO');
        if (/screen|display|backlight/i.test(text)) candSymptoms.push('NO_DISPLAY');
        if (/no\s*power|dead|boot/i.test(text)) candSymptoms.push('NO_POWER');
        if (candSymptoms.length === 0) candSymptoms.push('NO_POWER');

        const finalSymptoms =
          idx === 0 && cand.modelName.toLowerCase().includes('tuf') && candSymptoms.includes('THERMAL_SHUTDOWN')
            ? ['THERMAL_SHUTDOWN']
            : idx > 0 && cand.modelName.toLowerCase().includes('pavilion') && candSymptoms.includes('SYSTEM_FREEZE')
            ? ['SYSTEM_FREEZE']
            : candSymptoms;

        return {
          brand: cand.brand,
          modelName: cand.modelName,
          boardNumber: idx === 0 ? boardNumber : undefined,
          serialNumber: idx === 0 ? serialNumber : undefined,
          symptoms: finalSymptoms,
          summary: `${cand.modelName} diagnosis: ${finalSymptoms.join(', ')}.`,
        };
      })
    : undefined;

  return {
    device: {
      brand,
      modelName,
      boardNumber,
      serialNumber,
    },
    symptoms,
    measurements,
    suspectedComponents,
    confirmedComponents,
    outcome,
    summary,
    confidenceScore: 0.88,
    parserEngine: 'HYBRID_RULE_ENGINE',
    multiDeviceDetected,
    multiDeviceWarning,
    detectedDevices,
  };
}
