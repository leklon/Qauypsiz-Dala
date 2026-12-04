import {
  AIAnalysisResult,
  RejectionCategory,
  ReportCategory,
  UrgencyLevel,
} from "@/types/report";
import { CATEGORY_META, URGENCY_META } from "./categories";
import { AUES_COORDS, getDistanceMeters, guessAlmatyArea } from "./geo";
import { preCheckSpamOrAbuse } from "./rateLimit";

interface AnalyzeInput {
  description: string;
  address?: string;
  lat: number;
  lng: number;
  photoDataUrl?: string;
  lang?: "ru" | "kk";
}

const GEMINI_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
];

function buildFormalAppeal(
  authority: string,
  address: string,
  description: string,
  legalReference: string
): string {
  const today = new Date().toLocaleDateString("ru-RU");
  return `В ${authority}
От пользователя платформы гражданского мониторинга «Qauipsiz dala»
Дата: ${today}

ОБРАЩЕНИЕ
Прошу принять меры по факту выявленной проблемы по адресу: ${address}.
Описание ситуации: ${description.trim()}.

На основании: ${legalReference}.
Прошу провести проверку, устранить нарушение в установленный регламентный срок и обновить статус исполнения в системе.`;
}

function buildRejectedResult(
  reason: string,
  rejectionCategory: RejectionCategory,
  aiSource: "gemini" | "smart-engine"
): AIAnalysisResult {
  return {
    isValidViolation: false,
    rejectionReason: reason,
    rejectionCategory,
    category: "other",
    categoryLabel: CATEGORY_META.other.label,
    urgency: "low",
    urgencyLabel: URGENCY_META.low.label,
    authority: "",
    authorityContact: "",
    legalReference: "",
    slaDays: 0,
    title: "Обращение отклонено",
    formalAppeal: "",
    isEmergency: false,
    aiSource,
  };
}

export function smartLocalAnalyze(input: AnalyzeInput): AIAnalysisResult {
  const pre = preCheckSpamOrAbuse(input.description);
  if (!pre.passed) {
    return buildRejectedResult(
      pre.reason || "Обращение не прошло проверку на спам.",
      pre.category || "spam",
      "smart-engine"
    );
  }

  const text = input.description.toLowerCase();
  const address = input.address?.trim() || guessAlmatyArea(input.lat, input.lng);
  const nearAues =
    getDistanceMeters(input.lat, input.lng, AUES_COORDS.lat, AUES_COORDS.lng) < 350;

  let category: ReportCategory = "other";
  let urgency: UrgencyLevel = "medium";
  let authority = "Единая служба акимата Open Almaty (1308)";
  let authorityContact = "1308 · open-almaty.kz";
  let legalReference = "Правила благоустройства территории города Алматы";
  let slaDays = 5;
  let title = "Обращение по городской инфраструктуре";
  let isEmergency = false;
  let matchedDomain = false;

  if (
    /нарко|граффити|закладк|трафарет|телеграм.*стен|соль|меф|реклам.*нарк/.test(text)
  ) {
    matchedDomain = true;
    category = "narcograffiti";
    urgency = "high";
    authority =
      "Департамент полиции г. Алматы (УПН) и Аппарат акима района";
    authorityContact = "102 · УПН г. Алматы";
    legalReference =
      "Ст. 299-1 УК РК (Пропаганда или незаконная реклама наркотических средств)";
    slaDays = 1;
    title = "Незаконная реклама / наркограффити";
  } else if (
    /кампус|ауэс|aues|общежит|корпус|универ|турникет|аудитор|столов/.test(text) ||
    (nearAues && /вход|охрана|освещен.*двор|пандус|шлагбаум/.test(text))
  ) {
    matchedDomain = true;
    category = "campus";
    urgency = /опасн|искр|провод|авар|сломан.*двер/.test(text) ? "high" : "medium";
    authority = "Служба безопасности и АХЧ кампуса";
    authorityContact = "Дежурная служба кампуса";
    legalReference =
      "Внутренний регламент программы «Безопасный кампус» и нормы безопасности";
    slaDays = 2;
    title = "Проблема безопасности на территории кампуса";
  } else if (
    /фонар|освещ|темно|ламп|свет не горит|не горит свет|темный переулок|провод.*оборв|искр/.test(
      text
    )
  ) {
    matchedDomain = true;
    category = "lighting";
    urgency = /провод.*оборв|искр|током/.test(text) ? "critical" : "high";
    isEmergency = /провод.*оборв|искр|током/.test(text);
    authority = "ГКП на ПХВ «Алматы Қала Жарық»";
    authorityContact = "1308 · Диспетчерская Алматы Қала Жарық";
    legalReference =
      "Правила благоустройства г. Алматы (нормы наружного освещения улиц и дворов)";
    slaDays = 3;
    title = /провод|искр/.test(text)
      ? "Обрыв провода / опасность поражения током"
      : "Неисправность уличного освещения";
  } else if (
    /люк|яма|дорог|светофор|тротуар|асфальт|знак|зебр|переход|провал|колдобин|брусчатк|ливн|колодец|прорыв|труб|качел|площадк|перил|огражден|мостик|лестниц|пандус/.test(
      text
    )
  ) {
    matchedDomain = true;
    category = "roads";
    const isCriticalHazard = /люк|светофор|провал|прорыв|колодец|штыр|арматур/.test(
      text
    );
    urgency = isCriticalHazard ? "critical" : "high";
    authority = /люк|прорыв|колодец|труб/.test(text)
      ? "ГКП «Алматы Су» и Управление городской мобильности г. Алматы"
      : "Управление городской мобильности г. Алматы";
    authorityContact = "109 / 1308 · Городская диспетчерская";
    legalReference =
      "Закон РК «О дорожном движении» и нормативы содержания городской инфраструктуры";
    slaDays = isCriticalHazard ? 1 : 5;
    title = /люк|колодец/.test(text)
      ? "Открытый или повреждённый люк"
      : /светофор/.test(text)
        ? "Неисправность светофора"
        : "Опасный дефект городской инфраструктуры";
  } else if (
    /мусор|свалк|контейнер|ветк|дерев|отход|арык|засор|потоп|гряз|уборк|воня|запах/.test(
      text
    )
  ) {
    matchedDomain = true;
    category = "ecology";
    urgency = /дерев.*упал|накрен|потоп|прорыв/.test(text) ? "high" : "medium";
    authority = "Управление экологии и окружающей среды г. Алматы";
    authorityContact = "1308 · Экологический мониторинг Алматы";
    legalReference =
      "Ст. 505 КоАП РК (Нарушение правил благоустройства территорий городов)";
    slaDays = 3;
    title = /свалк|мусор|контейнер/.test(text)
      ? "Стихийная свалка / переполненные контейнеры"
      : "Нарушение благоустройства и экологии";
  } else if (
    /драк|угроз|пожар|нож|оружи|нападен|помогите|экстрен|горит|дым/.test(text)
  ) {
    matchedDomain = true;
    category = "safety";
    urgency = "critical";
    isEmergency = true;
    authority = "Департамент полиции г. Алматы / ДЧС (102 / 112)";
    authorityContact = "102 / 112 (Немедленный вызов)";
    legalReference =
      "Закон РК «Об органах внутренних дел» — угроза жизни и здоровью граждан";
    slaDays = 1;
    title = "Экстренная угроза общественной безопасности";
  } else if (
    /полиц|шум|хулиган|парковк|газон|пьян|дебош|вандал|опасн|камер|собак|самокат|проезд|слома|разби|не работа|протеч|течёт|течет|авар|поврежд|торчит|отвали|обруш|наруш/.test(
      text
    )
  ) {
    matchedDomain = true;
    category = "safety";
    urgency = "high";
    authority = "Департамент полиции г. Алматы (Местная полицейская служба)";
    authorityContact = "102 · Приложение Police 102";
    legalReference =
      /парковк|газон|проезд/.test(text)
        ? "Ст. 597 КоАП РК (Нарушение правил остановки или стоянки ТС)"
        : "Ст. 434 / 437 КоАП РК (Нарушение общественного порядка / тишины)";
    slaDays = 1;
    title = /парковк|газон|проезд/.test(text)
      ? "Нарушение правил парковки"
      : "Нарушение общественного порядка или безопасности";
  }

  // If text has zero indicators of an actual civic issue or violation -> reject cleanly
  if (!matchedDomain) {
    return buildRejectedResult(
      "В сообщении не обнаружено описание конкретного нарушения или проблемы городской среды. Уточните, что именно сломано, мешает проходу или создаёт угрозу безопасности.",
      "not_a_violation",
      "smart-engine"
    );
  }

  const cleanDesc = input.description.trim();

  return {
    isValidViolation: true,
    category,
    categoryLabel: CATEGORY_META[category].label,
    urgency,
    urgencyLabel: URGENCY_META[urgency].label,
    authority,
    authorityContact,
    legalReference,
    slaDays,
    title,
    formalAppeal: buildFormalAppeal(authority, address, cleanDesc, legalReference),
    isEmergency,
    aiSource: "smart-engine",
  };
}

export async function analyzeIssue(input: AnalyzeInput): Promise<AIAnalysisResult> {
  // Always run fast local anti-spam check first to protect API quota
  const pre = preCheckSpamOrAbuse(input.description);
  if (!pre.passed) {
    return buildRejectedResult(
      pre.reason || "Обращение не прошло проверку.",
      pre.category || "spam",
      "smart-engine"
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return smartLocalAnalyze(input);
  }

  const address = input.address?.trim() || guessAlmatyArea(input.lat, input.lng);
  const replyLang =
    input.lang === "kk"
      ? "казахском языке (Қазақ тілі)"
      : "русском языке";

  const prompt = `Ты строгий модератор и диспетчер городской платформы безопасности Алматы «Qauipsiz dala» (концепция «Заң мен тәртіп»).
Твоя задача:
1) Сначала определить, ЯВЛЯЕТСЯ ЛИ сообщение (и приложенное фото, если есть) РЕАЛЬНЫМ нарушением, проблемой городской инфраструктуры, экологии или угрозой безопасности.
2) ОТКЛОНЯЙ (isValidViolation: false), если это:
   - спам, реклама, бессмыслица, тестовые сообщения, приветствия, шутки, флуд;
   - обычное наблюдение без нарушения закона или правил благоустройства (например: «красивый закат», «люди гуляют», «человек просто сидит на скамейке», «кошка на дереве», «мне скучно», «пробки в городе без аварии/поломки»);
   - оскорбления, нецензурная лексика, личные конфликты без правонарушения;
   - фото, которое явно не относится к городской проблеме (например, мем, селфи, экран компьютера).
3) ПРИНИМАЙ (isValidViolation: true), если есть реальная проблема или нарушение: сломанный фонарь, открытый люк, яма, неисправный светофор, наркограффити, стихийная свалка, засор арыка, аварийное дерево, сломанная детская площадка/пандус, парковка на тротуаре/газоне, вандализм, нарушение тишины ночью, угроза безопасности, прорыв воды, обрыв провода и т.п.

Язык всех текстовых полей ответа (title, authority, legalReference, formalAppeal, rejectionReason): строго на ${replyLang}.

Координаты: ${input.lat}, ${input.lng}
Адрес/район: ${address}
Описание: "${input.description}"

Допустимые category: "safety" | "lighting" | "roads" | "ecology" | "campus" | "narcograffiti" | "other"
Допустимые urgency: "low" | "medium" | "high" | "critical"
Допустимые rejectionCategory: "spam" | "not_a_violation" | "abusive" | "gibberish"

Верни СТРОГО валидный JSON без markdown-обёртки:
{
  "isValidViolation": true или false,
  "rejectionReason": "если isValidViolation=false — вежливое чёткое объяснение (1-2 предложения), почему это не является нарушением или отклонено; иначе пустая строка",
  "rejectionCategory": "если isValidViolation=false — одна из допустимых категорий; иначе null",
  "category": "...",
  "urgency": "...",
  "authority": "точное название профильной службы г. Алматы",
  "authorityContact": "короткий контакт или номер (например 1308 · ... или 102 · ...)",
  "legalReference": "корректная ссылка на статью КоАП РК / УК РК / правила благоустройства г. Алматы",
  "slaDays": число дней на решение (1..7),
  "title": "короткий чёткий заголовок проблемы до 60 символов",
  "formalAppeal": "готовый вежливый официальный текст обращения для отправки в орган / eOtinish",
  "isEmergency": true только при прямой угрозе жизни прямо сейчас (драка, пожар, нападение, обрыв провода под током), иначе false
}`;

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];

  if (input.photoDataUrl && input.photoDataUrl.startsWith("data:image/")) {
    const [meta, base64Data] = input.photoDataUrl.split(",");
    const mimeMatch = meta.match(/data:(image\/[a-zA-Z0-9.+-]+);base64/);
    if (mimeMatch && base64Data) {
      parts.push({
        inline_data: {
          mime_type: mimeMatch[1],
          data: base64Data,
        },
      });
    }
  }

  for (const model of GEMINI_MODELS) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.15,
            },
          }),
        }
      );

      clearTimeout(timeout);
      if (!res.ok) continue;

      const json = await res.json();
      const rawText: string | undefined =
        json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) continue;

      const cleaned = rawText
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```$/i, "")
        .trim();

      const parsed = JSON.parse(cleaned);

      if (parsed.isValidViolation === false) {
        const validRej: RejectionCategory[] = [
          "spam",
          "not_a_violation",
          "abusive",
          "gibberish",
        ];
        const rejCat: RejectionCategory = validRej.includes(
          parsed.rejectionCategory
        )
          ? parsed.rejectionCategory
          : "not_a_violation";

        return buildRejectedResult(
          String(
            parsed.rejectionReason ||
              "Обращение не содержит признаков правонарушения или городской проблемы."
          ).slice(0, 280),
          rejCat,
          "gemini"
        );
      }

      const category: ReportCategory =
        parsed.category in CATEGORY_META ? parsed.category : "other";
      const urgency: UrgencyLevel =
        parsed.urgency in URGENCY_META ? parsed.urgency : "medium";

      return {
        isValidViolation: true,
        category,
        categoryLabel: CATEGORY_META[category].label,
        urgency,
        urgencyLabel: URGENCY_META[urgency].label,
        authority:
          parsed.authority || "Единая служба акимата Open Almaty (1308)",
        authorityContact: parsed.authorityContact || "1308 · Open Almaty",
        legalReference:
          parsed.legalReference || "Правила благоустройства г. Алматы",
        slaDays: Math.min(14, Math.max(1, Number(parsed.slaDays) || 3)),
        title: String(parsed.title || "Обращение на карте Алматы").slice(0, 80),
        formalAppeal:
          parsed.formalAppeal ||
          buildFormalAppeal(
            parsed.authority || "Open Almaty",
            address,
            input.description,
            parsed.legalReference || "Правила благоустройства г. Алматы"
          ),
        isEmergency: Boolean(parsed.isEmergency),
        aiSource: "gemini",
      };
    } catch {
      // Try next fallback model
    }
  }

  return smartLocalAnalyze(input);
}
