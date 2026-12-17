import { ScheduleEvent, EventCategory } from '../types';

export interface FlightLegInfo {
  from?: string;
  to?: string;
  time?: string;
  arrivalTime?: string;
  flightNo?: string;
  baggageWeight?: string;
}

export interface FlightInfoData {
  departure?: FlightLegInfo;
  return?: FlightLegInfo;
}

export interface OverviewDay {
  display: string;
  val: string;
  date: string;
  dayEvents: ScheduleEvent[];
}

export interface ExportPosterOptions {
  tripName: string;
  startDate: string;
  endDate: string;
  flightInfo: FlightInfoData;
  stayEvents: ScheduleEvent[];
  days: OverviewDay[];
}

interface CategoryStyle {
  text: string;
  bg: string;
  border: string;
  dot: string;
}

const FONT_FAMILY =
  "'jf-openhuninn', 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', -apple-system, BlinkMacSystemFont, sans-serif";

const getPosterCategoryStyle = (category?: string): CategoryStyle => {
  switch (category) {
    case EventCategory.FOOD:
    case '美食':
      return { text: '#C2410C', bg: '#FFF7ED', border: '#FED7AA', dot: '#F97316' };
    case EventCategory.SIGHTSEEING:
    case '景點':
      return { text: '#047857', bg: '#ECFDF5', border: '#A7F3D0', dot: '#10B981' };
    case EventCategory.SHOPPING:
    case '購物':
      return { text: '#BE185D', bg: '#FDF2F8', border: '#FBCFE8', dot: '#EC4899' };
    case EventCategory.TRANSPORT:
    case '交通':
      return { text: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE', dot: '#3B82F6' };
    case EventCategory.STAY:
    case '住宿':
      return { text: '#4338CA', bg: '#EEF2FF', border: '#C7D2FE', dot: '#6366F1' };
    default:
      return { text: '#475569', bg: '#F8FAFC', border: '#E2E8F0', dot: '#94A3B8' };
  }
};

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
};

const wrapTextLines = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] => {
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = '';

  for (const ch of chars) {
    if (ch === '\n') {
      lines.push(current);
      current = '';
      continue;
    }
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
};

const truncateText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string => {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text);
  let out = '';
  for (const ch of chars) {
    if (ctx.measureText(out + ch + '…').width > maxWidth) break;
    out += ch;
  }
  return out + '…';
};

interface FlowToken {
  type: 'stop' | 'arrow';
  label: string;
  time?: string;
  style?: CategoryStyle;
  width: number;
}

const layoutDayStops = (
  ctx: CanvasRenderingContext2D,
  events: ScheduleEvent[],
  maxLineWidth: number
): FlowToken[][] => {
  if (events.length === 0) return [];

  const chipFont = `700 13px ${FONT_FAMILY}`;
  const timeFont = `700 11.5px ${FONT_FAMILY}`;
  const arrowFont = `700 12px ${FONT_FAMILY}`;
  const chipPadX = 9;
  const arrowGap = 6;

  ctx.font = arrowFont;
  const arrowWidth = ctx.measureText('→').width + arrowGap * 2;

  const lines: FlowToken[][] = [];
  let currentLine: FlowToken[] = [];
  let currentWidth = 0;

  events.forEach((ev, idx) => {
    const isReserved = Boolean(ev.notes && ev.notes.includes('已預約'));
    const timeText = ev.time?.trim() || '';
    const nameText = `${ev.location || '未命名地點'}${isReserved ? ' ⭐' : ''}`;
    const style = getPosterCategoryStyle(ev.category);

    let timeWidth = 0;
    if (timeText) {
      ctx.font = timeFont;
      timeWidth = ctx.measureText(timeText).width + 5;
    }

    const buildStopToken = (maxAllowedWidth: number): FlowToken => {
      ctx.font = chipFont;
      const maxNameWidth = Math.max(40, maxAllowedWidth - chipPadX * 2 - timeWidth);
      const displayLabel = truncateText(ctx, nameText, maxNameWidth);
      const labelWidth = ctx.measureText(displayLabel).width;
      const chipWidth = Math.min(maxAllowedWidth, chipPadX * 2 + timeWidth + labelWidth);
      return {
        type: 'stop',
        label: displayLabel,
        time: timeText || undefined,
        style,
        width: chipWidth,
      };
    };

    const stopToken = buildStopToken(maxLineWidth);

    const needsArrow = idx > 0;
    const neededWidth = currentLine.length === 0 ? stopToken.width : (needsArrow ? arrowWidth : 0) + stopToken.width;

    if (currentLine.length > 0 && currentWidth + neededWidth > maxLineWidth) {
      lines.push(currentLine);
      const wrappedToken = buildStopToken(Math.max(80, maxLineWidth - arrowWidth));
      currentLine = [
        { type: 'arrow', label: '→', width: arrowWidth },
        wrappedToken,
      ];
      currentWidth = arrowWidth + wrappedToken.width;
    } else {
      if (currentLine.length > 0 && needsArrow) {
        currentLine.push({ type: 'arrow', label: '→', width: arrowWidth });
        currentWidth += arrowWidth;
      }
      currentLine.push(stopToken);
      currentWidth += stopToken.width;
    }
  });

  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  return lines;
};

const hasFlightData = (leg?: FlightLegInfo) =>
  Boolean(leg && (leg.from || leg.to || leg.flightNo || leg.time || leg.arrivalTime));

const formatDateRange = (startDate: string, endDate: string) => {
  const startParts = startDate ? startDate.split('-') : [];
  const endParts = endDate ? endDate.split('-') : [];
  const start = startDate ? startDate.replace(/-/g, '.') : '';
  const sameYear = startParts.length === 3 && endParts.length === 3 && startParts[0] === endParts[0];
  const end =
    endParts.length === 3
      ? sameYear
        ? `${endParts[1]}.${endParts[2]}`
        : `${endParts[0]}.${endParts[1]}.${endParts[2]}`
      : endDate;
  if (start && end) return `${start} - ${end}`;
  return start || end || '';
};

export async function exportItineraryPoster(options: ExportPosterOptions): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const { tripName, startDate, endDate, flightInfo, stayEvents, days } = options;

  if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
    try {
      await Promise.race([
        (document as any).fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    } catch {
      // Ignore font readiness errors
    }
  }

  const W = 750;
  const DPR = 2;
  const PADDING_X = 36;
  const CARD_W = W - PADDING_X * 2;
  const CARD_PAD_X = 20;
  const INNER_W = CARD_W - CARD_PAD_X * 2;
  const LINE_H = 34;

  // Offscreen measure context
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const showFlights = hasFlightData(flightInfo?.departure) || hasFlightData(flightInfo?.return);

  // Measure stays
  const measuredStays = stayEvents.map((stay) => {
    const stayDaysDisplay =
      stay.stayDays !== undefined && stay.stayDays !== ''
        ? typeof stay.stayDays === 'number'
          ? `${stay.stayDays} 晚`
          : String(stay.stayDays)
        : '';
    const checkParts = [
      stay.checkIn ? `Check-in ${stay.checkIn}` : '',
      stay.checkOut ? `Check-out ${stay.checkOut}` : '',
    ].filter(Boolean);
    const periodText = [stayDaysDisplay, ...checkParts].filter(Boolean).join(' · ');

    mCtx.font = `500 12.5px ${FONT_FAMILY}`;
    const addressLines = stay.address?.trim()
      ? wrapTextLines(mCtx, stay.address.trim(), INNER_W - 12)
      : [];

    const blockHeight =
      22 +
      (periodText ? 18 : 0) +
      (addressLines.length > 0 ? addressLines.length * 17 + 4 : 0);

    return {
      stay,
      periodText,
      addressLines,
      blockHeight,
    };
  });

  // Measure days
  const measuredDays = days.map((day) => {
    const flowLines = layoutDayStops(mCtx, day.dayEvents, INNER_W);
    const contentHeight = flowLines.length > 0 ? flowLines.length * LINE_H : 26;
    const cardHeight = 46 + contentHeight + 14;
    return {
      day,
      flowLines,
      cardHeight,
    };
  });

  // Total height calculation
  let totalH = 42; // top padding
  totalH += 88; // Header section
  if (showFlights) {
    totalH += 108 + 16;
  }
  if (measuredStays.length > 0) {
    const staysInnerH = measuredStays.reduce((sum, s) => sum + s.blockHeight, 0) + Math.max(0, measuredStays.length - 1) * 14;
    totalH += 44 + staysInnerH + 18 + 16;
  }
  measuredDays.forEach((d) => {
    totalH += d.cardHeight + 12;
  });
  totalH += 72; // Legend + footer

  const canvas = document.createElement('canvas');
  canvas.width = W * DPR;
  canvas.height = Math.ceil(totalH) * DPR;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  ctx.scale(DPR, DPR);
  ctx.textBaseline = 'middle';

  // 1. Soft warm hand-drawn cream background
  ctx.fillStyle = '#FAF6EE';
  ctx.fillRect(0, 0, W, totalH);

  // Subtle paper dot grid
  ctx.fillStyle = 'rgba(139, 115, 85, 0.08)';
  for (let gx = 20; gx < W; gx += 22) {
    for (let gy = 20; gy < totalH; gy += 22) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Top decorative tape strip
  ctx.fillStyle = '#E6D8C3';
  drawRoundedRect(ctx, W / 2 - 58, 12, 116, 10, 5);
  ctx.fill();

  let cursorY = 42;

  // 2. Header
  const displayTripName = tripName?.trim() || 'GoGoTrip 旅程';
  ctx.fillStyle = '#3F352C';
  ctx.font = `900 28px ${FONT_FAMILY}`;
  const headerTitle = truncateText(ctx, displayTripName, CARD_W - 110);
  ctx.fillText(headerTitle, PADDING_X, cursorY + 18);

  // Brand tag top-right
  ctx.font = `800 11px ${FONT_FAMILY}`;
  const brandTag = 'GoGoTrip';
  const brandTagW = ctx.measureText(brandTag).width + 20;
  ctx.fillStyle = '#4B3F35';
  drawRoundedRect(ctx, W - PADDING_X - brandTagW, cursorY + 4, brandTagW, 24, 12);
  ctx.fill();
  ctx.fillStyle = '#FAF6EE';
  ctx.fillText(brandTag, W - PADDING_X - brandTagW + 10, cursorY + 16);

  // Date range & day count
  const dateRangeText = formatDateRange(startDate, endDate);
  const subtitleText = [dateRangeText, days.length > 0 ? `共 ${days.length} 天行程總覽` : '行程總覽']
    .filter(Boolean)
    .join('  ·  ');
  ctx.fillStyle = '#8C7A68';
  ctx.font = `700 13.5px ${FONT_FAMILY}`;
  ctx.fillText(subtitleText, PADDING_X, cursorY + 48);

  // Divider dashed line
  ctx.save();
  ctx.strokeStyle = 'rgba(75, 63, 53, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(PADDING_X, cursorY + 70);
  ctx.lineTo(W - PADDING_X, cursorY + 70);
  ctx.stroke();
  ctx.restore();

  cursorY += 88;

  const drawCardShell = (y: number, h: number, fill = '#FFFFFF', stroke = '#E8DFD1') => {
    ctx.save();
    ctx.shadowColor = 'rgba(75, 63, 53, 0.06)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = fill;
    drawRoundedRect(ctx, PADDING_X, y, CARD_W, h, 18);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.25;
    drawRoundedRect(ctx, PADDING_X, y, CARD_W, h, 18);
    ctx.stroke();
  };

  // 3. Flight Info Card
  if (showFlights) {
    const flightCardH = 108;
    drawCardShell(cursorY, flightCardH, '#FFFFFF', '#DCE7F3');

    const drawFlightColumn = (
      colX: number,
      colW: number,
      label: string,
      badgeBg: string,
      badgeColor: string,
      leg?: FlightLegInfo
    ) => {
      // Badge
      ctx.fillStyle = badgeBg;
      drawRoundedRect(ctx, colX, cursorY + 16, 62, 20, 10);
      ctx.fill();
      ctx.fillStyle = badgeColor;
      ctx.font = `800 10.5px ${FONT_FAMILY}`;
      ctx.fillText(label, colX + 10, cursorY + 26);

      let baggageWidth = 0;
      if (leg?.baggageWeight) {
        ctx.fillStyle = '#94A3B8';
        ctx.font = `700 10.5px ${FONT_FAMILY}`;
        const bagText = truncateText(ctx, `🧳 ${leg.baggageWeight}kg`, Math.max(48, colW - 72));
        baggageWidth = ctx.measureText(bagText).width;
        ctx.fillText(bagText, colX + colW - baggageWidth, cursorY + 26);
      }

      if (leg?.flightNo) {
        ctx.fillStyle = '#64748B';
        ctx.font = `800 11.5px ${FONT_FAMILY}`;
        const maxFlightNoWidth = Math.max(36, colW - 70 - (baggageWidth > 0 ? baggageWidth + 8 : 0));
        ctx.fillText(truncateText(ctx, leg.flightNo, maxFlightNoWidth), colX + 70, cursorY + 26);
      }

      // Route
      const from = leg?.from || '---';
      const to = leg?.to || '---';
      ctx.fillStyle = '#1E293B';
      ctx.font = `900 20px ${FONT_FAMILY}`;
      ctx.fillText(truncateText(ctx, `${from}  ✈  ${to}`, colW), colX, cursorY + 58);

      // Times
      const timeStr = [leg?.time || '--:--', leg?.arrivalTime ? `→ ${leg.arrivalTime}` : '']
        .filter(Boolean)
        .join(' ');
      ctx.fillStyle = '#64748B';
      ctx.font = `700 12px ${FONT_FAMILY}`;
      ctx.fillText(truncateText(ctx, timeStr, colW), colX, cursorY + 84);
    };

    const colW = (INNER_W - 28) / 2;
    drawFlightColumn(PADDING_X + CARD_PAD_X, colW, '出發航班', '#E0F2FE', '#0369A1', flightInfo.departure);

    // Middle vertical dashed divider
    ctx.save();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(W / 2, cursorY + 18);
    ctx.lineTo(W / 2, cursorY + flightCardH - 18);
    ctx.stroke();
    ctx.restore();

    drawFlightColumn(W / 2 + 14, colW, '回程航班', '#FFE4E6', '#BE123C', flightInfo.return);

    cursorY += flightCardH + 16;
  }

  // 4. Accommodation Card
  if (measuredStays.length > 0) {
    const staysInnerH =
      measuredStays.reduce((sum, s) => sum + s.blockHeight, 0) +
      Math.max(0, measuredStays.length - 1) * 14;
    const stayCardH = 44 + staysInnerH + 18;
    drawCardShell(cursorY, stayCardH, '#FFFDF9', '#DDD6FE');

    ctx.fillStyle = '#3730A3';
    ctx.font = `800 13px ${FONT_FAMILY}`;
    ctx.fillText('🛏️ 住宿資訊', PADDING_X + CARD_PAD_X, cursorY + 24);

    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PADDING_X + CARD_PAD_X, cursorY + 40);
    ctx.lineTo(W - PADDING_X - CARD_PAD_X, cursorY + 40);
    ctx.stroke();

    let stayY = cursorY + 54;
    measuredStays.forEach((item, idx) => {
      if (idx > 0) {
        ctx.strokeStyle = '#F1F5F9';
        ctx.beginPath();
        ctx.moveTo(PADDING_X + CARD_PAD_X, stayY - 7);
        ctx.lineTo(W - PADDING_X - CARD_PAD_X, stayY - 7);
        ctx.stroke();
      }

      ctx.fillStyle = '#1E293B';
      ctx.font = `800 14.5px ${FONT_FAMILY}`;
      ctx.fillText(
        truncateText(ctx, item.stay.location || '住宿', INNER_W),
        PADDING_X + CARD_PAD_X,
        stayY + 6
      );
      stayY += 22;

      if (item.periodText) {
        ctx.fillStyle = '#6366F1';
        ctx.font = `700 12px ${FONT_FAMILY}`;
        ctx.fillText(item.periodText, PADDING_X + CARD_PAD_X, stayY + 4);
        stayY += 18;
      }

      if (item.addressLines.length > 0) {
        ctx.fillStyle = '#64748B';
        ctx.font = `500 12.5px ${FONT_FAMILY}`;
        item.addressLines.forEach((line) => {
          ctx.fillText(line, PADDING_X + CARD_PAD_X, stayY + 5);
          stayY += 17;
        });
        stayY += 4;
      }

      if (idx < measuredStays.length - 1) {
        stayY += 14;
      }
    });

    cursorY += stayCardH + 16;
  }

  // 5. Day Cards
  measuredDays.forEach(({ day, flowLines, cardHeight }) => {
    drawCardShell(cursorY, cardHeight, '#FFFFFF', '#E8DFD1');

    // Day badge
    const badgeLabel = `DAY ${day.display}`;
    ctx.font = `900 11.5px ${FONT_FAMILY}`;
    const badgeW = ctx.measureText(badgeLabel).width + 18;
    ctx.fillStyle = '#4B3F35';
    drawRoundedRect(ctx, PADDING_X + CARD_PAD_X, cursorY + 13, badgeW, 22, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(badgeLabel, PADDING_X + CARD_PAD_X + 9, cursorY + 24);

    // Date label
    ctx.fillStyle = '#78716C';
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.fillText(day.date, PADDING_X + CARD_PAD_X + badgeW + 10, cursorY + 24);

    // Stop count on right
    const countLabel = `${day.dayEvents.length} 站`;
    ctx.fillStyle = '#A8A29E';
    ctx.font = `700 11.5px ${FONT_FAMILY}`;
    const countW = ctx.measureText(countLabel).width;
    ctx.fillText(countLabel, W - PADDING_X - CARD_PAD_X - countW, cursorY + 24);

    // Subtle divider
    ctx.strokeStyle = '#F5F0E8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PADDING_X + CARD_PAD_X, cursorY + 42);
    ctx.lineTo(W - PADDING_X - CARD_PAD_X, cursorY + 42);
    ctx.stroke();

    // Stops flow chain
    if (flowLines.length === 0) {
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 12.5px ${FONT_FAMILY}`;
      ctx.fillText('尚未安排行程', PADDING_X + CARD_PAD_X, cursorY + 60);
    } else {
      flowLines.forEach((line, lineIdx) => {
        let x = PADDING_X + CARD_PAD_X;
        const centerY = cursorY + 62 + lineIdx * LINE_H;

        line.forEach((token) => {
          if (token.type === 'arrow') {
            ctx.fillStyle = '#B8ADA0';
            ctx.font = `700 12px ${FONT_FAMILY}`;
            const aw = ctx.measureText('→').width;
            ctx.fillText('→', x + (token.width - aw) / 2, centerY);
            x += token.width;
          } else if (token.style) {
            const chipH = 26;
            const chipY = centerY - chipH / 2;

            ctx.fillStyle = token.style.bg;
            drawRoundedRect(ctx, x, chipY, token.width, chipH, 8);
            ctx.fill();

            ctx.strokeStyle = token.style.border;
            ctx.lineWidth = 1;
            drawRoundedRect(ctx, x, chipY, token.width, chipH, 8);
            ctx.stroke();

            let textX = x + 9;
            if (token.time) {
              ctx.fillStyle = token.style.dot;
              ctx.font = `700 11.5px ${FONT_FAMILY}`;
              ctx.fillText(token.time, textX, centerY + 0.5);
              textX += ctx.measureText(token.time).width + 5;
            }

            ctx.fillStyle = token.style.text;
            ctx.font = `700 13px ${FONT_FAMILY}`;
            ctx.fillText(token.label, textX, centerY + 0.5);

            x += token.width;
          }
        });
      });
    }

    cursorY += cardHeight + 12;
  });

  // 6. Legend & Footer
  const legendItems = [
    { label: '美食', color: '#F97316' },
    { label: '景點', color: '#10B981' },
    { label: '購物', color: '#EC4899' },
    { label: '交通', color: '#3B82F6' },
    { label: '住宿', color: '#6366F1' },
  ];

  let lx = PADDING_X + 4;
  const legendY = cursorY + 18;
  ctx.font = `700 11.5px ${FONT_FAMILY}`;
  legendItems.forEach((item) => {
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(lx + 4, legendY, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#78716C';
    ctx.fillText(item.label, lx + 12, legendY + 0.5);
    lx += 12 + ctx.measureText(item.label).width + 14;
  });

  ctx.fillStyle = '#D97706';
  ctx.fillText('⭐ 已預約', lx + 2, legendY + 0.5);

  ctx.fillStyle = '#A8A29E';
  ctx.font = `600 11px ${FONT_FAMILY}`;
  const footerRight = 'Made with GoGoTrip';
  const frW = ctx.measureText(footerRight).width;
  ctx.fillText(footerRight, W - PADDING_X - frW, legendY + 0.5);

  // Convert to PNG Blob
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to generate PNG image'));
      },
      'image/png',
      1
    );
  });

  const safeName = (displayTripName.replace(/[\\/:*?"<>|]/g, '_').trim() || 'GoGoTrip');
  const fileName = `${safeName}-行程總覽.png`;

  // Prefer native navigator.share on mobile browsers if supported
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (isMobile && typeof navigator.share === 'function' && typeof File !== 'undefined') {
    const file = new File([blob], fileName, { type: 'image/png' });
    const canShareFile =
      typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : true;
    if (canShareFile) {
      try {
        await navigator.share({
          files: [file],
          title: `${displayTripName} 行程總覽`,
        });
        return 'shared';
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return 'cancelled';
        }
        // Fallback to direct download if share is blocked (e.g. iframe context)
      }
    }
  }

  // Standard direct PNG download
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 3000);

  return 'downloaded';
}
