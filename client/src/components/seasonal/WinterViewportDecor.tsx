import { memo } from "react";
import { useLocation } from "react-router-dom";
import { useSeasonalTheme } from "../../contexts/SeasonalThemeContext";

const HIDDEN_ROUTE_PATTERNS = [
  /^\/exams\/[^/]+\/take(?:\/|$)/,
  /^\/adaptive-test(?:\/|$)/,
  /^\/arena\/(?!new$|history$)[^/]+/,
  /^\/quiz-arena\/(?!new$|history$)[^/]+/,
  /^\/code-duel\/(?!new$|dashboard$)[^/]+/,
  /^\/robot-arena\/[^/]+/,
  /^\/whiteboard\/[^/]+/,
  /^\/code-lab(?:\/|$)/,
  /^\/lessons\/[^/]+/,
  /^\/projects(?:\/|$)/,
  /^\/achievements(?:\/|$)/,
  /^\/journey(?:\/|$)/,
];

function shouldHideViewportDecor(pathname: string): boolean {
  return HIDDEN_ROUTE_PATTERNS.some((re) => re.test(pathname));
}

/**
 * Full-viewport Christmas framing mounted inside Layout's right content column
 * (`relative flex min-w-0 flex-1 flex-col overflow-hidden`).
 * Automatically stays aligned whether Sidebar is expanded or collapsed.
 *
 * All layers are pointer-events-none select-none; bottom-right snowbank leaves
 * clear room (`right-24`) for the floating PeerChatWidget launcher.
 */
export const WinterViewportDecor = memo(function WinterViewportDecor() {
  const { showCornerDecor, showSantaSleigh, intensity } = useSeasonalTheme();
  const location = useLocation();

  if (shouldHideViewportDecor(location.pathname)) return null;

  const isFull = intensity === "full";

  return (
    <>
      {showCornerDecor && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[25] overflow-hidden select-none [contain:layout_paint]"
        >
          {/* Top-left overhanging pine swag + swaying red bauble */}
          <div className="absolute -left-1 top-11 sm:top-10">
            <img
              src="/winter/sprites/corner-pine-left.webp"
              alt=""
              loading="lazy"
              decoding="async"
              className="w-[54px] object-contain opacity-90 drop-shadow-sm sm:w-[84px] lg:w-[106px]"
            />
            {isFull && (
              <img
                src="/winter/sprites/bauble-red.webp"
                alt=""
                loading="lazy"
                decoding="async"
                className="winter-sway absolute left-4 top-7 hidden h-6 w-auto object-contain drop-shadow-sm sm:block lg:left-5 lg:top-9 lg:h-7"
              />
            )}
          </div>

          {/* Top-right overhanging pine swag + swaying gold bauble */}
          <div className="absolute -right-1 top-11 sm:top-10">
            <img
              src="/winter/sprites/corner-pine-right.webp"
              alt=""
              loading="lazy"
              decoding="async"
              className="w-[54px] object-contain opacity-90 drop-shadow-sm sm:w-[84px] lg:w-[106px]"
            />
            {isFull && (
              <img
                src="/winter/sprites/bauble-gold.webp"
                alt=""
                loading="lazy"
                decoding="async"
                className="winter-sway absolute right-4 top-7 hidden h-6 w-auto object-contain drop-shadow-sm sm:block lg:right-5 lg:top-9 lg:h-7"
                style={{ animationDelay: "1.4s" }}
              />
            )}
          </div>

          {/* Bottom-left compact snowbank village cluster (xl+) — hugs outer bottom edge */}
          {isFull ? (
            <div className="absolute bottom-0 left-0 hidden items-end xl:block">
              <div className="relative h-[68px] w-[170px] opacity-95 drop-shadow-sm">
                <img
                  src="/winter/sprites/snowbank-left.webp"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute -bottom-2 left-0 w-[166px] object-contain"
                />
                <img
                  src="/winter/sprites/christmas-tree.webp"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute bottom-[10px] left-1 h-[54px] w-auto object-contain"
                />
                <img
                  src="/winter/sprites/gingerbread-house.webp"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute bottom-[8px] left-[46px] h-[38px] w-auto object-contain"
                />
                <img
                  src="/winter/sprites/gift-pile.webp"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute bottom-[6px] left-[86px] h-[26px] w-auto object-contain"
                />
              </div>
            </div>
          ) : (
            <img
              src="/winter/sprites/gift-pile.webp"
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute bottom-1 left-2 hidden h-9 w-auto object-contain opacity-90 drop-shadow-sm md:block"
            />
          )}

          {/* Compact bottom-left accent on md..xl */}
          {isFull && (
            <div className="absolute bottom-0 left-1 hidden items-end gap-0.5 md:flex xl:hidden">
              <img
                src="/winter/sprites/christmas-tree.webp"
                alt=""
                loading="lazy"
                decoding="async"
                className="h-12 w-auto object-contain opacity-90 drop-shadow-sm"
              />
              <img
                src="/winter/sprites/gift-pile.webp"
                alt=""
                loading="lazy"
                decoding="async"
                className="h-7 w-auto object-contain opacity-90 drop-shadow-sm"
              />
            </div>
          )}

          {/* Bottom-right compact snowbank + snowman + reindeer + snow globe (xl+), clear of Chat pill */}
          {isFull ? (
            <div className="absolute bottom-0 right-24 hidden xl:block">
              <div className="relative h-[68px] w-[178px] opacity-95 drop-shadow-sm">
                <img
                  src="/winter/sprites/snowbank-right.webp"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute -bottom-2 right-0 w-[174px] object-contain"
                />
                <img
                  src="/winter/sprites/snow-globe.webp"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute bottom-[6px] left-[16px] h-[32px] w-auto object-contain"
                />
                <img
                  src="/winter/sprites/reindeer-cute.webp"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute bottom-[9px] left-[48px] h-[42px] w-auto object-contain"
                />
                <img
                  src="/winter/sprites/snowman-mochi.webp"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute bottom-[10px] right-[12px] h-[48px] w-auto object-contain"
                />
              </div>
            </div>
          ) : (
            <img
              src="/winter/sprites/snowman-mochi.webp"
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute bottom-1 right-24 hidden h-10 w-auto object-contain opacity-90 drop-shadow-sm md:block"
            />
          )}

          {/* Compact bottom-right snowman on md..xl */}
          {isFull && (
            <img
              src="/winter/sprites/snowman-mochi.webp"
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute bottom-1 right-24 hidden h-11 w-auto object-contain opacity-90 drop-shadow-sm md:block xl:hidden"
            />
          )}
        </div>
      )}

      {/* Periodic flying Santa sleigh gliding right beneath the header icicles (full mode only) */}
      {showSantaSleigh && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-[44px] z-[26] overflow-hidden select-none"
        >
          <img
            src="/winter/sprites/santa-sleigh.webp"
            alt=""
            loading="lazy"
            decoding="async"
            className="winter-sleigh-fly h-9 w-auto object-contain opacity-85 drop-shadow-md sm:h-10"
          />
        </div>
      )}
    </>
  );
});
