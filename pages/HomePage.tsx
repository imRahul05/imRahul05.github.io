import React, { Suspense, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Mail,
  MapPin,
  ArrowRight,
  BookOpen,
  Eye,
  Orbit,
  Volume2,
  VolumeX,
} from "lucide-react";
import { GithubIcon, LinkedinIcon } from "@/components/BrandIcons";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Skeleton } from "@/components/ui/skeleton";
import { DATA } from "../data/data";
import { LazyWhenVisible } from "../components/LazyWhenVisible";
import { SectionTitle } from "../components/SectionTitle";
import { ProjectCard } from "../components/project/ProjectCard";
import { Education } from "../components/education/Education";
import { Experience } from "../components/experience/Experience";
import { SocialLink } from "../components/SocialLink";
import { DigitalClock } from "../components/DigitalClock";
import { XIcon } from "../components/XIcon";
import { AnimatedRoleTitle } from "../components/AnimatedRoleTitle";
import {
  ViewportBackChrome,
  ViewportFrontChrome,
} from "../components/blueprint/ViewportChrome";
import { ScrambleText } from "../components/blueprint/ScrambleText";
import { DimensionLine } from "../components/blueprint/DimensionLine";
import {
  focusOrreryBody,
  ORRERY_COLLAPSE_STATE_EVENT,
  ORRERY_COLLISION_EVENT,
  orreryState,
} from "../components/blueprint/orreryState";
import type { SolarCollapseMode } from "../components/blueprint/orreryState";
import { useReveal } from "../components/blueprint/useReveal";
import { cdnImage, cdnVideo } from "@/lib/cdn";
import { afterLoadIdle } from "@/lib/idle";
import { NowBuilding } from "../components/iso/NowBuilding";
import {
  getGargantuaMuted,
  setGargantuaMuted,
  stopGargantuaScore,
} from "../components/utils/gargantuaAudio";

// Dynamically loaded ONLY on tablet, laptop & desktop (>= 768px) so mobile
// phones never download, parse, or run WebGL / shader code.
const OrreryCanvas = React.lazy(
  () => import("../components/blueprint/OrreryCanvas"),
);

// Below the fold: code + GitHub API call load only when scrolled near.
const BuildRhythm = React.lazy(() => import("../components/BuildRhythm"));

const SOLAR_MEDIA_QUERY = "(min-width: 768px)";

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [hasFlippedManually, setHasFlippedManually] = useState(false);
  const [isShowingVideo, setIsShowingVideo] = useState(false);
  const [isSolarSupported, setIsSolarSupported] = useState<boolean>(() => {
    if (typeof window === "undefined") {
      return false;
    }
    return window.matchMedia(SOLAR_MEDIA_QUERY).matches;
  });
  const [isCardHidden, setIsCardHidden] = useState(false);
  const [collisionCount, setCollisionCount] = useState<number>(
    () => orreryState.collisions,
  );
  const [collapseMode, setCollapseMode] = useState<SolarCollapseMode>(
    () => orreryState.collapseMode,
  );
  const [isCollapseCurtain, setIsCollapseCurtain] = useState(false);
  const [isScoreMuted, setIsScoreMuted] = useState<boolean>(() =>
    getGargantuaMuted(),
  );
  const [hasTriedSolarView, setHasTriedSolarView] = useState<boolean>(() => {
    if (typeof window === "undefined") {
      return true;
    }
    try {
      return sessionStorage.getItem("solar-view-tried") === "1";
    } catch {
      return false;
    }
  });
  const [showSolarNudge, setShowSolarNudge] = useState(false);
  const [isIntroReveal, setIsIntroReveal] = useState<boolean>(() => {
    if (typeof window === "undefined") {
      return false;
    }
    return (
      window.matchMedia(SOLAR_MEDIA_QUERY).matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  });
  const profileVideoRef = useRef<HTMLVideoElement | null>(null);

  // Dynamically mount/unmount the 3D solar system when crossing tablet/mobile breakpoint
  useEffect(() => {
    const mq = window.matchMedia(SOLAR_MEDIA_QUERY);
    const onChange = (e: MediaQueryListEvent) => {
      setIsSolarSupported(e.matches);
      if (!e.matches) {
        setIsCardHidden(false);
        setIsIntroReveal(false);
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Brief unobstructed solar system reveal on initial load (tablet/desktop only)
  useEffect(() => {
    if (!isIntroReveal) {
      return;
    }
    const timer = window.setTimeout(() => {
      setIsIntroReveal(false);
    }, 1350);
    return () => window.clearTimeout(timer);
  }, [isIntroReveal]);

  // Subtle one-time CAD nudge below Solar View button after intro settles
  useEffect(() => {
    if (!isSolarSupported || hasTriedSolarView || isCardHidden) {
      return;
    }
    const showTimer = window.setTimeout(() => setShowSolarNudge(true), 2200);
    const hideTimer = window.setTimeout(() => setShowSolarNudge(false), 9200);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
    };
  }, [isSolarSupported, hasTriedSolarView, isCardHidden]);

  // Track planetary collisions and stellar collapse phase in Solar View
  useEffect(() => {
    let revealTimer: number | null = null;
    const onCollision = (e: Event) => {
      setCollisionCount((e as CustomEvent<number>).detail);
    };
    const onCollapseState = (e: Event) => {
      const mode = (e as CustomEvent<SolarCollapseMode>).detail;
      setCollapseMode(mode);
      if (revealTimer !== null) {
        window.clearTimeout(revealTimer);
        revealTimer = null;
      }
      if (mode === "collapsing") {
        // Temporarily part the portfolio card so the user watches the Sun collapse into Gargantua
        setIsIntroReveal(false);
        setShowSolarNudge(false);
        setIsCollapseCurtain(true);
      } else if (mode === "blackhole") {
        // Bring the card back once the last planet has been torn apart, not over it
        revealTimer = window.setTimeout(() => {
          setIsCollapseCurtain(false);
        }, 2700);
      } else {
        setIsCollapseCurtain(false);
      }
    };
    window.addEventListener(ORRERY_COLLISION_EVENT, onCollision);
    window.addEventListener(ORRERY_COLLAPSE_STATE_EVENT, onCollapseState);
    return () => {
      if (revealTimer !== null) {
        window.clearTimeout(revealTimer);
      }
      window.removeEventListener(ORRERY_COLLISION_EVENT, onCollision);
      window.removeEventListener(ORRERY_COLLAPSE_STATE_EVENT, onCollapseState);
      stopGargantuaScore();
    };
  }, []);

  // Allow Escape key to restore the portfolio card when in Solar View
  useEffect(() => {
    if (!isCardHidden) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsCardHidden(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isCardHidden]);
  // The flip-side profile video is decorative: request a right-sized copy
  // only once the page has loaded and gone idle, instead of at full size
  // in parallel with the critical resources.
  const [profileVideoSrc, setProfileVideoSrc] = useState<string | undefined>();
  useEffect(
    () =>
      afterLoadIdle(() =>
        setProfileVideoSrc(cdnVideo(DATA.personal.profileVideo, 128)),
      ),
    [],
  );
  useReveal();

  const headerRef = useRef<HTMLElement | null>(null);
  const spacerRef = useRef<HTMLDivElement | null>(null);
  const expandedHeightRef = useRef<number>(0);
  const scrolledRef = useRef(false);
  const lockUntilRef = useRef<number>(0);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const mobileQuery = window.matchMedia("(max-width: 639px)");
    const thresholdsRef = {
      current: mobileQuery.matches
        ? { shrinkAt: 120, expandAt: 20 }
        : { shrinkAt: 140, expandAt: 25 },
    };

    const syncThresholds = () => {
      thresholdsRef.current = mobileQuery.matches
        ? { shrinkAt: 120, expandAt: 20 }
        : { shrinkAt: 140, expandAt: 25 };

      if (!scrolledRef.current && headerRef.current) {
        expandedHeightRef.current = headerRef.current.offsetHeight;
      }
    };

    const applyHeaderState = () => {
      rafRef.current = null;

      const header = headerRef.current;
      if (!header) return;

      const now = performance.now();
      if (now < lockUntilRef.current) {
        if (!unlockTimerRef.current) {
          unlockTimerRef.current = setTimeout(
            () => {
              unlockTimerRef.current = null;
              applyHeaderState();
            },
            Math.ceil(lockUntilRef.current - now) + 16,
          );
        }
        return;
      }

      const { shrinkAt, expandAt } = thresholdsRef.current;
      const scrollY = window.scrollY;
      const nextIsScrolled =
        scrollY > shrinkAt
          ? true
          : scrollY < expandAt
            ? false
            : scrolledRef.current;

      if (nextIsScrolled === scrolledRef.current) {
        return;
      }

      // Capture exact expanded height before collapsing so spacer compensates 1:1
      if (nextIsScrolled && !scrolledRef.current) {
        expandedHeightRef.current = header.offsetHeight;
      }

      scrolledRef.current = nextIsScrolled;
      lockUntilRef.current = now + 350;
      header.classList.toggle("is-scrolled", nextIsScrolled);

      if (spacerRef.current) {
        if (nextIsScrolled) {
          const collapsedEstimate = mobileQuery.matches ? 76 : 82;
          const delta = Math.max(
            0,
            expandedHeightRef.current - collapsedEstimate,
          );
          spacerRef.current.style.height = `${delta}px`;
        } else {
          spacerRef.current.style.height = "0px";
        }
      }
    };

    const handleScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(applyHeaderState);
    };

    syncThresholds();
    applyHeaderState();

    window.addEventListener("scroll", handleScroll, { passive: true });
    mobileQuery.addEventListener("change", syncThresholds);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      mobileQuery.removeEventListener("change", syncThresholds);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    };
  }, []);

  const featuredProjects = DATA.projects
    .filter((p) => "featured" in p && p.featured)
    .slice(0, 4);

  const handleViewAllProjects = () => {
    navigate("/projects");
    window.scrollTo(0, 0);
  };

  const handleViewBlogs = () => {
    navigate("/blogs");
    window.scrollTo(0, 0);
  };

  const handleProfileToggle = () => {
    setHasFlippedManually(true);
    setIsShowingVideo((prev) => {
      const next = !prev;
      const videoEl = profileVideoRef.current;
      if (videoEl) {
        if (next) {
          videoEl.currentTime = 0;
          videoEl.play().catch(() => undefined);
        } else {
          videoEl.pause();
        }
      }
      return next;
    });
  };

  const isSheetHidden =
    isSolarSupported && (isCardHidden || isIntroReveal || isCollapseCurtain);

  return (
    <div className="relative min-h-screen [overflow-anchor:none]">
      {/* Dynamically loaded 3D WebGL solar system — tablet, laptop & desktop only */}
      {isSolarSupported && (
        <Suspense fallback={null}>
          <OrreryCanvas
            interactive={isCardHidden}
            className={cn(
              "orrery-enter fixed inset-0 z-0",
              isCardHidden
                ? "pointer-events-auto touch-none cursor-grab active:cursor-grabbing"
                : "pointer-events-none",
            )}
          />
        </Suspense>
      )}
      <ViewportBackChrome />
      <ViewportFrontChrome />

      {/* Standalone Solar View & audio mute controls next to ⌘K (tablet, laptop & desktop only) */}
      {isSolarSupported && (
        <div className="group/solar fixed top-5 right-[4.8rem] z-[900] flex flex-col items-end">
          <div className="flex items-center gap-2">
            {/* Mute/unmute audio toggle while Gargantua score is playing in Dark Mode */}
            {collapseMode !== "normal" && (
              <button
                type="button"
                onClick={() => {
                  const next = !isScoreMuted;
                  setIsScoreMuted(next);
                  setGargantuaMuted(next);
                }}
                aria-label={
                  isScoreMuted ? "Unmute space score" : "Mute space score"
                }
                className="cad-btn inline-flex cursor-pointer items-center justify-center bg-card/92 px-2 py-1.5 font-mono text-[0.7rem] text-foreground backdrop-blur-md"
              >
                {isScoreMuted ? (
                  <VolumeX size={13} className="text-muted-foreground" />
                ) : (
                  <Volume2 size={13} className="text-amber-500" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setIsIntroReveal(false);
                setIsCollapseCurtain(false);
                setShowSolarNudge(false);
                if (!hasTriedSolarView) {
                  setHasTriedSolarView(true);
                  try {
                    sessionStorage.setItem("solar-view-tried", "1");
                  } catch {
                    // Ignore storage restrictions
                  }
                }
                setIsCardHidden((prev) => !prev);
              }}
              onMouseEnter={() => setShowSolarNudge(false)}
              aria-pressed={isCardHidden}
              aria-label={
                isCardHidden
                  ? "Show portfolio card"
                  : "Hide portfolio card to view full 3D solar system and collide planets"
              }
              className={cn(
                "cad-btn relative inline-flex cursor-pointer items-center gap-1.5 bg-card/92 px-3 py-1.5 font-mono text-[0.7rem] font-medium tracking-[0.04em] text-foreground backdrop-blur-md",
                isCardHidden && "border-accent text-accent",
              )}
            >
              {isCardHidden ? (
                <>
                  <Eye size={13} className="text-accent" />
                  <span>Show Card</span>
                </>
              ) : (
                <>
                  <Orbit size={13} className="text-accent" />
                  <span>Solar View</span>
                  {!hasTriedSolarView && (
                    <span
                      aria-hidden="true"
                      className="ml-0.5 h-1.5 w-1.5 animate-pulse-glow rounded-full bg-accent"
                    />
                  )}
                </>
              )}
            </button>
          </div>

          {/* Subtle non-disruptive discovery hint below the Solar View button */}
          {!isCardHidden && (
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none mt-1.5 border border-border-light bg-background/90 px-2 py-1 font-mono text-[0.58rem] tracking-[0.06em] whitespace-nowrap text-muted-foreground uppercase backdrop-blur-md transition-opacity duration-300",
                showSolarNudge
                  ? "opacity-100"
                  : "opacity-0 group-hover/solar:opacity-100",
              )}
            >
              Drag &amp; collide planets
            </div>
          )}
        </div>
      )}

      {/* Subtle interactive hint bar when the data card is hidden */}
      {isSolarSupported && isCardHidden && (
        <div
          role="status"
          className="pointer-events-none fixed top-5 left-1/2 z-[890] inline-flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2.5 border border-border-light bg-background/85 px-3 py-1.5 font-mono text-[0.62rem] tracking-[0.07em] whitespace-nowrap text-muted-foreground uppercase backdrop-blur-md"
        >
          <span className="h-1.5 w-1.5 shrink-0 animate-pulse-glow rounded-full bg-accent" />
          <span className="text-foreground">Drag planet to collide</span>
          <span aria-hidden="true" className="text-border">
            ·
          </span>
          <span>Drag space to orbit</span>
          <span aria-hidden="true" className="text-border">
            ·
          </span>
          <span>Scroll to zoom</span>
          {collisionCount > 0 && (
            <>
              <span aria-hidden="true" className="text-border">
                ·
              </span>
              <span className="font-semibold text-amber-500 dark:text-amber-400">
                {collisionCount} {collisionCount === 1 ? "impact" : "impacts"}
              </span>
            </>
          )}
        </div>
      )}

      <main
        className={cn(
          "blueprint-sheet relative z-[1] mx-auto min-h-screen max-w-[44rem] px-6 py-16 transition-[opacity,transform] duration-500 ease-out sm:my-10 sm:px-10 lg:max-w-[48rem] lg:px-14",
          isSheetHidden
            ? "pointer-events-none translate-y-3 scale-[0.985] opacity-0"
            : "translate-y-0 scale-100 opacity-100",
        )}
      >
        {/* Registration marks + sheet caption */}
        <span aria-hidden="true" className="reg-mark -top-[7px] -left-[7px]" />
        <span aria-hidden="true" className="reg-mark -top-[7px] -right-[7px]" />
        <span
          aria-hidden="true"
          className="reg-mark -bottom-[7px] -left-[7px]"
        />
        <span
          aria-hidden="true"
          className="reg-mark -right-[7px] -bottom-[7px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-6 right-0 left-0 hidden items-center justify-between font-mono text-[0.58rem] tracking-[0.1em] text-muted-foreground uppercase sm:flex"
        >
          <span>Sheet 01 — rahul_kumar.portfolio</span>
          <span>Scale 1:1 · Units px</span>
        </div>

        {/* HEADER */}
        <header
          ref={headerRef}
          className="group sticky top-0 z-50 lg:top-4 bg-background/92 backdrop-blur-[12px] py-4 -mt-4 mb-8 flex flex-row justify-between items-start gap-6 sm:gap-8 border-b border-transparent transition-[gap,padding,border-color,background-color] duration-300 ease-out [&.is-scrolled]:items-center [&.is-scrolled]:gap-4 [&.is-scrolled]:py-2.5 [&.is-scrolled]:border-b-border"
        >
          <div>
            <div className="w-fit">
              <h1
                aria-label={DATA.personal.name}
                className="font-sans text-[2.1rem] sm:text-[2.6rem] font-semibold mb-1 tracking-[-0.045em] leading-[1.05] transition-[font-size,margin-bottom] duration-300 ease-out group-[.is-scrolled]:text-[1.15rem] group-[.is-scrolled]:mb-[0.1rem]"
              >
                <ScrambleText text={DATA.personal.name} />
              </h1>
              <DimensionLine className="mb-2.5 group-[.is-scrolled]:hidden" />
            </div>
            <AnimatedRoleTitle className="mb-3.5 group-[.is-scrolled]:text-[0.68rem] group-[.is-scrolled]:mb-[0.15rem]" />
            <div className="flex items-center gap-1.5 mb-2 font-mono text-[0.72rem] text-muted-foreground transition-[font-size,margin-bottom] duration-300 ease-out group-[.is-scrolled]:mb-0 group-[.is-scrolled]:text-[0.68rem]">
              <MapPin size={13} className="text-accent" />
              {DATA.personal.location}
            </div>
            <div className="flex items-center gap-2 font-mono text-[0.72rem] text-muted-foreground mb-4 transition-[font-size,margin-bottom,opacity] duration-300 ease-out group-[.is-scrolled]:hidden">
              <span className="w-2 h-2 bg-accent animate-pulse-glow shrink-0" />
              <span>
                Building{" "}
                <HoverCard>
                  <HoverCardTrigger
                    href={DATA.personal.currentlyBuilding.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-foreground font-medium tracking-[0.01em] cursor-pointer underline decoration-accent decoration-1 underline-offset-[4px] relative transition-colors duration-200 ease-out hover:text-accent"
                  >
                    {DATA.personal.currentlyBuilding.name}
                  </HoverCardTrigger>
                  <HoverCardContent
                    align="start"
                    side="bottom"
                    sideOffset={12}
                    className="w-auto p-0 bg-transparent border-0 shadow-none ring-0"
                  >
                    <img
                      src={cdnImage(
                        DATA.personal.currentlyBuilding.previewImage,
                        280,
                      )}
                      alt={DATA.personal.currentlyBuilding.name}
                      decoding="async"
                      className="w-[280px] max-w-[80vw] border border-border bg-card"
                    />
                  </HoverCardContent>
                </HoverCard>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleProfileToggle}
            aria-label={
              isShowingVideo
                ? "Switch profile avatar to photo"
                : "Switch profile avatar to video"
            }
            title={
              isShowingVideo
                ? "Click to show photo"
                : "Click to play profile video"
            }
            className="relative inline-grid place-items-center shrink-0 cursor-pointer rounded-full border-0 bg-transparent p-0 outline-none profile-aura-ring focus-visible:ring-2 focus-visible:ring-accent"
          >
            <div
              className={cn(
                "relative w-24 h-24 sm:w-32 sm:h-32 flip-3d z-[1] transition-[width,height,transform] duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] group-[.is-scrolled]:w-14 group-[.is-scrolled]:h-14",
                !hasFlippedManually &&
                  isImageLoaded &&
                  isVideoReady &&
                  "animate-coin-flip",
                hasFlippedManually && isShowingVideo && "flip-rotate-y-180",
              )}
            >
              {/* Front Side - Profile Image */}
              <div className="absolute w-full h-full flip-backface-hidden rounded-full overflow-hidden z-[2]">
                {!isImageLoaded && (
                  <Skeleton className="w-full h-full rounded-full animate-shimmer bg-transparent" />
                )}
                <img
                  src={DATA.personal.image}
                  alt={DATA.personal.name}
                  width={128}
                  height={128}
                  fetchPriority="high"
                  decoding="async"
                  className={cn(
                    "w-full h-full object-cover border border-foreground rounded-full shrink-0 transition-[width,height] duration-300 ease-out dark:grayscale",
                    !isImageLoaded && "hidden",
                  )}
                  onLoad={() => setIsImageLoaded(true)}
                />
              </div>
              {/* Back Side - Video */}
              <div className="absolute w-full h-full flip-backface-hidden flip-rotate-y-180 rounded-full overflow-hidden">
                <video
                  ref={profileVideoRef}
                  className="w-full h-full object-cover rounded-full border border-foreground transition-[width,height] duration-300 ease-out"
                  src={profileVideoSrc}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="auto"
                  onCanPlayThrough={() => setIsVideoReady(true)}
                />
              </div>
            </div>
          </button>
        </header>
        <div
          ref={spacerRef}
          aria-hidden="true"
          className="h-0 transition-[height] duration-300 ease-out"
        />

        {/* BIO */}
        <section
          className="mb-12"
          data-reveal
          data-hud-section="Hero"
          data-hud-index="00"
        >
          <p className="max-w-[560px] text-[1.02rem] leading-[1.75] text-foreground/85">
            {DATA.personal.bio}
          </p>
        </section>

        {/* SKILLS (CAD Micro-Chips) — each one is a body in the orrery */}
        <section
          className="mb-12"
          data-reveal
          data-hud-section="Stack"
          data-hud-index="00"
        >
          <p className="mb-2.5 font-mono text-[0.62rem] tracking-[0.1em] text-muted-foreground uppercase">
            <span className="text-accent">◎</span> Stack in orbit — hover or tap
            to locate
          </p>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {DATA.skills.map((skill) => (
              <Badge
                key={skill}
                variant="outline"
                tabIndex={0}
                onMouseEnter={() => focusOrreryBody(skill)}
                onMouseLeave={() => focusOrreryBody(null)}
                onFocus={() => focusOrreryBody(skill)}
                onBlur={() => focusOrreryBody(null)}
                className="cad-chip cad-chip-orbit h-auto cursor-crosshair bg-card px-2.5 py-1 text-[0.72rem] font-normal text-secondary-foreground"
              >
                {skill}
              </Badge>
            ))}
          </div>
        </section>

        {/* NOW BUILDING — isometric pipeline diorama */}
        <section
          className="mb-12"
          data-reveal
          data-hud-section="Now Building"
          data-hud-index="01"
        >
          <NowBuilding />
        </section>

        {/* EXPERIENCE */}
        <div data-reveal data-hud-section="Experience" data-hud-index="02">
          <Experience />
        </div>

        {/* EDUCATION */}
        <div data-reveal data-hud-section="Education" data-hud-index="03">
          <Education />
        </div>

        {/* FEATURED PROJECTS */}
        <section
          className="mb-12"
          data-reveal
          data-hud-section="Projects"
          data-hud-index="04"
        >
          <SectionTitle index="04">Featured Projects</SectionTitle>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            {featuredProjects.map((project) => (
              <ProjectCard key={project.name} {...project} />
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              className="cad-btn inline-flex items-center justify-between px-5 py-3.5 bg-foreground text-background font-mono text-[0.75rem] font-medium tracking-[0.06em] uppercase cursor-pointer hover:opacity-88"
              onClick={handleViewAllProjects}
            >
              <span>View All Projects ({DATA.projects.length})</span>
              <ArrowRight size={15} />
            </button>
            <button
              type="button"
              className="cad-btn-blue inline-flex items-center justify-between px-5 py-3.5 font-mono text-[0.75rem] font-medium tracking-[0.06em] uppercase cursor-pointer"
              onClick={handleViewBlogs}
            >
              <span>Read Architecture Blogs</span>
              <BookOpen size={15} />
            </button>
          </div>
        </section>

        {/* CONTRIBUTION GRAPH */}
        <section
          className="mb-12"
          data-reveal
          data-hud-section="Build Rhythm"
          data-hud-index="05"
        >
          <SectionTitle index="05">Build Rhythm</SectionTitle>
          <LazyWhenVisible placeholderClassName="h-[168px] w-full">
            <BuildRhythm />
          </LazyWhenVisible>
        </section>

        {/* FOOTER */}
        <footer className="mt-20 border-t border-border pt-8 pb-16">
          <div className="flex flex-row flex-wrap items-center gap-4 sm:gap-8">
            <SocialLink
              href={`mailto:${DATA.personal.email}`}
              icon={Mail}
              label="Email"
            />
            <SocialLink
              href={`https://${DATA.personal.github}`}
              icon={GithubIcon}
              label="GitHub"
            />
            <SocialLink
              href={`https://${DATA.personal.linkedin}`}
              icon={LinkedinIcon}
              label="LinkedIn"
            />
            <SocialLink
              href={`https://${DATA.personal.X}`}
              icon={XIcon}
              label="X"
            />
            <div className="ml-auto">
              <DigitalClock />
            </div>
          </div>
          {/* Drawing title block */}
          <dl className="mt-8 grid grid-cols-2 border-t border-l border-border font-mono text-[0.62rem] tracking-[0.06em] uppercase sm:grid-cols-4">
            {[
              ["Drawn by", DATA.personal.name],
              ["Location", "12.97°N 77.59°E"],
              ["Sheet", "01 of 01"],
              [
                "Rev",
                `${new Date().getFullYear()}.${String(new Date().getMonth() + 1).padStart(2, "0")}`,
              ],
            ].map(([label, value]) => (
              <div
                key={label}
                className="border-r border-b border-border px-3 py-2"
              >
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="m-0 text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-muted-foreground">
            © {new Date().getFullYear()} {DATA.personal.name}. Built with React,
            TypeScript, Tailwind CSS, Base UI — and a hand-rolled 3D canvas
            orrery.
          </p>
        </footer>
      </main>
    </div>
  );
};

export default HomePage;
