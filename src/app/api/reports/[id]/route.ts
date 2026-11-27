import { NextRequest, NextResponse } from "next/server";
import { isServiceAuthenticated } from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  tryRegisterVote,
  tryRemoveVote,
} from "@/lib/rateLimit";
import { mergeIntoReport, supportReport, updateReportStatus } from "@/lib/store";
import { ReportStatus } from "@/types/report";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ip = getClientIp(req);
    const body = await req.json();
    const { action, status, officialComment, resolutionPhotoDataUrl } = body;

    let updated = null;

    if (action === "support") {
      const limit = checkRateLimit("vote", ip, 30, 5 * 60 * 1000);
      if (!limit.allowed) {
        return NextResponse.json(
          { error: `Слишком частые нажатия. Подождите ${limit.retryAfterSec} сек.` },
          { status: 429 }
        );
      }
      if (!tryRegisterVote(ip, id)) {
        return NextResponse.json(
          { error: "Вы уже поддержали это обращение." },
          { status: 409 }
        );
      }
      updated = await supportReport(id, 1);
    } else if (action === "unsupport") {
      if (!tryRemoveVote(ip, id)) {
        return NextResponse.json(
          { error: "Голос для отмены не найден." },
          { status: 409 }
        );
      }
      updated = await supportReport(id, -1);
    } else if (action === "merge") {
      const limit = checkRateLimit("merge", ip, 5, 10 * 60 * 1000);
      if (!limit.allowed) {
        return NextResponse.json(
          { error: `Превышен лимит объединений. Подождите ${limit.retryAfterSec} сек.` },
          { status: 429 }
        );
      }
      if (!tryRegisterVote(ip, id)) {
        return NextResponse.json(
          { error: "Вы уже присоединились к этому обращению." },
          { status: 409 }
        );
      }
      updated = await mergeIntoReport(id);
    } else if (action === "status") {
      if (!isServiceAuthenticated(req)) {
        return NextResponse.json(
          { error: "Требуется авторизация сотрудника службы (PIN-код)." },
          { status: 401 }
        );
      }

      const validStatuses: ReportStatus[] = ["new", "in_progress", "resolved"];
      if (!validStatuses.includes(status)) {
        return NextResponse.json({ error: "Неверный статус." }, { status: 400 });
      }
      const safeResPhoto =
        resolutionPhotoDataUrl === null
          ? null
          : typeof resolutionPhotoDataUrl === "string" &&
              resolutionPhotoDataUrl.startsWith("data:image/") &&
              resolutionPhotoDataUrl.length < 3_000_000
            ? resolutionPhotoDataUrl
            : undefined;

      updated = await updateReportStatus(
        id,
        status,
        typeof officialComment === "string"
          ? officialComment.trim().slice(0, 500)
          : undefined,
        safeResPhoto
      );
    } else {
      return NextResponse.json({ error: "Неизвестное действие." }, { status: 400 });
    }

    if (!updated) {
      return NextResponse.json({ error: "Заявка не найдена." }, { status: 404 });
    }

    return NextResponse.json({ report: updated });
  } catch (err) {
    console.error("PATCH report error:", err);
    return NextResponse.json(
      { error: "Ошибка обновления заявки." },
      { status: 500 }
    );
  }
}
