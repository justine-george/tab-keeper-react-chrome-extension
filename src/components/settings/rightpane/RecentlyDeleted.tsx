import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { css } from '@emotion/react';

import Button from '../../common/Button';
import { prepareLayoutGlide } from '../../common/layoutGlide';
import { EmptyRecentlyDeletedModal } from '../../modals/EmptyRecentlyDeletedModal';
import { useFontFamily } from '../../../hooks/useFontFamily';
import { useRecentlyDeleted } from '../../../hooks/useRecentlyDeleted';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { useToday } from '../../../hooks/useToday';
import type { AppDispatch, RootState } from '../../../redux/store';
import { restoreDeletedSession } from '../../../redux/slices/tabContainerDataStateSlice';
import { DURATION, TYPE } from '../../../styles/scale';
import { daysLeft, sessionWhen } from '../../../utils/functions/sessionDate';
import { sectionInsetCss } from './sectionInset';
import {
  clearRows,
  clearsAtOnce,
  fadeInEmptyLine,
  holdScroll,
  type RowsClear,
} from './clearRows';

// One width for Restore and Empty, kept when text beside them is long, so the
// column of buttons lines up.
const SAME_WIDTH = 'width: 8rem; flex-shrink: 0; justify-content: center;';
// KAN-1107. Empty with nothing to clear is off, dimmed whole as an unavailable row button is.
const OFF_OPACITY = 0.3;

/**
 * Settings → Recently deleted (KAN-595). Sessions deleted on this device in the
 * last 30 days, newest first; Restore on every row, and Empty for all of them,
 * behind a confirm that says it cannot be undone.
 */
export function RecentlyDeleted() {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t, i18n } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const today = useToday();
  const timeFormat = useSelector(
    (state: RootState) => state.settingsDataState.timeFormat
  );
  const { shown, now, empty } = useRecentlyDeleted();
  const [confirming, setConfirming] = useState(false);
  // KAN-1107. The rows Empty is clearing, drawn while they fade and close; `faded` once none can be seen.
  const [clearing, setClearing] = useState<{
    rows: typeof shown;
    faded: boolean;
  } | null>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  const motion = useRef<RowsClear | null>(null);
  const letGoScroll = useRef<() => void>(() => undefined);
  const lineId = useId();
  const rows = clearing?.rows ?? shown;
  const emptied = clearing === null ? shown.length === 0 : clearing.faded;
  // Only Empty's clear fades the line in; opened empty, or after the last Restore, it is just there.
  const lineArrives = clearing?.faded === true;
  useLayoutEffect(() => {
    if (lineArrives && lineRef.current !== null)
      fadeInEmptyLine(lineRef.current);
  }, [lineArrives]);
  // Before paint: rows still drawn once the clear is over (it failed, or one arrived) show whole.
  useLayoutEffect(() => {
    if (clearing !== null) return;
    motion.current?.cancel();
    motion.current = null;
  }, [clearing]);
  useEffect(() => () => letGoScroll.current(), []);

  const clear = () => {
    setConfirming(false);
    const emptying = empty();
    const failed = (error: unknown) =>
      console.error('Recently deleted: could not empty', error);
    if (columnRef.current !== null) {
      letGoScroll.current();
      letGoScroll.current = holdScroll(columnRef.current);
    }
    const block = rowsRef.current;
    if (block === null || clearsAtOnce(block)) {
      emptying.catch(failed);
      return;
    }
    const playing = clearRows(block);
    motion.current = playing;
    setClearing({ rows: shown, faded: false });
    playing.faded.then(
      () => setClearing((c) => c && { ...c, faded: true }),
      () => undefined
    );
    emptying.catch((error: unknown) => {
      setClearing(null);
      failed(error);
    });
    Promise.all([playing.closed, emptying]).then(
      () => setClearing(null),
      () => undefined
    );
  };
  // KAN-987. Restore closes up the rows below as a saved delete does; the last row
  // going leaves the list empty at once (his pick A), as Empty does.
  const restore = (session: (typeof shown)[number]['session']) => {
    if (shown.length > 1 && columnRef.current !== null)
      prepareLayoutGlide([columnRef.current], 'delete');
    void dispatch(restoreDeletedSession(session));
  };

  const text = (size: string, color: string) => css`
    font-family: ${FONT_FAMILY};
    font-size: ${size};
    line-height: 1.45;
    color: ${color};
    margin: 0;
  `;

  const detail = (tabCount: number, deletedAt: number) => {
    const left = daysLeft(deletedAt, now);
    return [
      t('DeletedSessionTabs', { count: tabCount }),
      t('DeletedOn', {
        when: sessionWhen(deletedAt, i18n.language, timeFormat, today),
      }),
      ...(left === null ? [] : [t('DaysLeft', { count: left })]),
    ].join(' · ');
  };

  return (
    <div
      data-settings-section
      css={css`
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        ${sectionInsetCss()}
        width: 100%;
        margin-top: 20px;
      `}
    >
      {/* The settings reading width: a wide full view must not put Restore a screen away from its session. */}
      <div
        ref={columnRef}
        data-recently-deleted-column
        css={css`
          width: 100%;
          max-width: 36rem;
        `}
      >
        <div
          css={css`
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            width: 100%;
            min-height: 48px;
          `}
        >
          {/* Top, not centred, and line-height normal: the title sits 20px down like every panel's (KAN-606). */}
          <div
            css={css`
              align-self: flex-start;
            `}
          >
            <span
              css={[
                text(TYPE.BODY, COLORS.LABEL_L1_COLOR),
                css`
                  line-height: normal;
                `,
              ]}
            >
              {t('Recently deleted')}
            </span>
            <p
              css={[
                text(TYPE.SECONDARY, COLORS.LABEL_L1_COLOR),
                css`
                  margin-top: 4px;
                `,
              ]}
            >
              {t('Kept for 30 days, then permanently deleted.')}
            </p>
          </div>
          {/* KAN-1107. Always there, so the text beside it never rewraps. */}
          <span
            css={css`
              display: inline-flex;
              flex-shrink: 0;
              opacity: ${emptied ? OFF_OPACITY : 1};
              transition: opacity ${DURATION.COLOR};
              @media (prefers-reduced-motion: reduce) {
                transition: none;
              }
            `}
          >
            <Button
              text={t('EmptyRecentlyDeleted')}
              iconType="delete"
              variant="danger"
              style={SAME_WIDTH}
              ariaDisabled={emptied}
              ariaDescribedBy={emptied ? lineId : undefined}
              onClick={() => {
                if (clearing === null) setConfirming(true);
              }}
            />
          </span>
        </div>

        {/* The divider stays when the list is empty, with the empty line under it in the rows' cell. */}
        <div
          css={css`
            display: grid;
            width: 100%;
            margin-top: 12px;
            border-top: 1px solid ${COLORS.DIVIDER_COLOR};
          `}
        >
          {emptied && (
            <p
              ref={lineRef}
              id={lineId}
              css={[
                text(TYPE.SECONDARY, COLORS.LABEL_L2_COLOR),
                css`
                  grid-area: 1 / 1;
                  align-self: start;
                  padding-top: 12px;
                `,
              ]}
            >
              {t('Nothing deleted in the last 30 days.')}
            </p>
          )}
          {rows.length > 0 && (
            <div
              ref={rowsRef}
              css={css`
                grid-area: 1 / 1;
                display: grid;
              `}
            >
              {rows.map(({ session, deletedAt }) => (
                <div
                  key={session.tabGroupId}
                  data-testid="recently-deleted-row"
                  data-deleted-session-id={session.tabGroupId}
                  css={css`
                    display: grid;
                    grid-template-columns: minmax(0, 1fr) auto;
                    align-items: center;
                    gap: 12px;
                    padding: 8px 0;
                    /* KAN-721 R6 (his pick): only the line under the heading;
                       the rows are set apart by their space and their Restore. */
                  `}
                >
                  <div
                    css={css`
                      min-width: 0;
                    `}
                  >
                    <p
                      css={[
                        text(TYPE.BODY, COLORS.TEXT_COLOR),
                        css`
                          white-space: nowrap;
                          overflow: hidden;
                          text-overflow: ellipsis;
                        `,
                      ]}
                    >
                      {session.title}
                    </p>
                    <p
                      css={[
                        text(TYPE.SECONDARY, COLORS.LABEL_L2_COLOR),
                        css`
                          font-variant-numeric: tabular-nums;
                        `,
                      ]}
                    >
                      {detail(session.tabCount, deletedAt)}
                    </p>
                  </div>
                  <Button
                    text={t('RestoreDeletedSession')}
                    ariaLabel={t('RestoreDeletedSessionNamed', {
                      title: session.title,
                    })}
                    iconType="undo"
                    variant="chip"
                    style={SAME_WIDTH}
                    onClick={() => restore(session)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {confirming && (
        <EmptyRecentlyDeletedModal
          count={shown.length}
          onCancel={() => setConfirming(false)}
          onConfirm={clear}
        />
      )}
    </div>
  );
}
