import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { clearAccessToken, useAuthStatus } from "../api";
import {
  FaReact,
  FaAngular,
  FaNodeJs,
  FaVuejs,
} from "react-icons/fa";
import { SiNextdotjs, SiSpringboot, SiVite } from "react-icons/si";

const frameworks = [
  {
    name: "React",
    mark: <FaReact />,
    tone: "react",
    type: "Frontend framework",
    description: "Build modern interactive web applications.",
    command: "Create React project",
  },
  {
    name: "Angular",
    mark: <FaAngular />,
    tone: "angular",
    type: "Frontend framework",
    description: "The platform for ambitious web experiences.",
    command: "Create Angular project",
  },
  {
    name: "Vue",
    mark: <FaVuejs />,
    tone: "vue",
    type: "Frontend framework",
    description: "A progressive framework for every builder.",
    command: "Create Vue project",
  },
  {
    name: "Next.js",
    mark: <SiNextdotjs />,
    tone: "next",
    type: "Full-stack framework",
    description: "Ship production-ready React at speed.",
    command: "Create Next.js project",
  },
  {
    name: "Node.js",
    mark: <FaNodeJs />,
    tone: "node",
    type: "Backend runtime",
    description: "Build fast, scalable network services.",
    command: "Create Node.js project",
  },
  {
    name: "Spring Boot",
    mark: <SiSpringboot />,
    tone: "spring",
    type: "Backend framework",
    description: "Production-grade Java, without the ceremony.",
    command: "Create Spring project",
  },
];

const projectTypes = [
  {
    mark: <FaReact />,
    name: "React App",
    description: "Interactive UI",
    framework: "React",
  },
  {
    mark: <FaAngular />,
    name: "Angular App",
    description: "Structured web",
    framework: "Angular",
  },
  {
    mark: <FaVuejs />,
    name: "Vue App",
    description: "Progressive UI",
    framework: "Vue",
  },
  {
    mark: <SiNextdotjs />,
    name: "Next.js App",
    description: "Full-stack web",
    framework: "Next.js",
  },
  {
    mark: <FaNodeJs />,
    name: "Node.js API",
    description: "Server runtime",
    framework: "Node.js",
  },
  {
    mark: <SiSpringboot />,
    name: "Spring Boot",
    description: "Java service",
    framework: "Spring Boot",
  },
  {
    mark: <SiVite />,
    name: "Vite Project",
    description: "Lightning fast",
    framework: null,
  },
];

function LandingPage() {
  const [activeIndex, setActiveIndex] = useState(0);
  const isAuthenticated = useAuthStatus();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef(null);
  const dragStart = useRef(null);

  const active = frameworks[activeIndex];

  // --------------------------------------------------
  // Carousel navigation
  // --------------------------------------------------

  const move = (direction) => {
    setActiveIndex(
      (current) =>
        (current + direction + frameworks.length) %
        frameworks.length
    );
  };

  // --------------------------------------------------
  // Keyboard navigation
  // --------------------------------------------------

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "ArrowLeft") {
        move(-1);
      }

      if (event.key === "ArrowRight") {
        move(1);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!profileMenuOpen) return undefined;

    const closeOnOutsideClick = (event) => {
      if (!profileMenuRef.current?.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setProfileMenuOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [profileMenuOpen]);

  // --------------------------------------------------
  // Get framework based on carousel position
  // --------------------------------------------------

  const getCard = (offset) => {
    return frameworks[
      (activeIndex + offset + frameworks.length) %
      frameworks.length
    ];
  };

  // --------------------------------------------------
  // Select framework from project tile
  // --------------------------------------------------

  const selectFramework = (frameworkName) => {
    const index = frameworks.findIndex(
      (framework) => framework.name === frameworkName
    );

    if (index !== -1) {
      setActiveIndex(index);
    }
  };

  const handleLogout = () => {
    setProfileMenuOpen(false);
    clearAccessToken();
  };

  return (
    <main className="landing-shell">

      {/* ==================================================
          BACKGROUND
      ================================================== */}

      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <div className="blueprint-grid" />

      {/* ==================================================
          NAVIGATION
      ================================================== */}

      <nav className="topbar">

        {/* Brand */}

        <a
          className="brand"
          href="#top"
          aria-label="CodeForge home"
        >
          <span className="brand-mark">
            ⌘
          </span>

          CodeForge
        </a>

        {/* Navigation Links */}

        <div className="nav-links">

          <a href="#projects">
            Projects
          </a>

          <a href="#templates">
            Templates
          </a>

          <a href="#docs">
            Documentation
          </a>

          <a
            href="https://github.com/vikasmakwana123/CodeForge"
            target="_blank"
            rel="noreferrer"
          >
            GitHub ↗
          </a>

        </div>

        {/* Navigation Actions */}

        <div className="nav-actions">

          {isAuthenticated ? (
            <div className="profile-menu-wrap" ref={profileMenuRef}>
              <button
                className="profile-trigger"
                type="button"
                onClick={() => setProfileMenuOpen((open) => !open)}
                aria-label="Open profile menu"
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                aria-controls="landing-profile-menu"
              >
                <img src="/ProfileImage.webp" alt="" />
                <span>Profile</span>
                <span className="profile-menu-chevron" aria-hidden="true">▾</span>
              </button>
              {profileMenuOpen && (
                <div className="profile-menu-dropdown" id="landing-profile-menu" role="menu">
                  <Link
                    className="profile-menu-item"
                    to="/myprojects"
                    role="menuitem"
                    onClick={() => setProfileMenuOpen(false)}
                  >
                    My Projects
                  </Link>
                  <button
                    className="profile-menu-item profile-menu-logout"
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link className="sign-in" to="/login">Sign in</Link>
              <Link className="start-button" to="/register">
                Get started <span>↗</span>
              </Link>
            </>
          )}

        </div>

      </nav>

      {/* ==================================================
          HERO
      ================================================== */}

      <section
        className="hero"
        id="top"
      >

        <div className="eyebrow">

          <span className="status-dot" />

          YOUR CLOUD WORKSPACE

          <span className="eyebrow-rule" />

          {String(activeIndex + 1).padStart(2, "0")} / 06

        </div>

        <h1>
          Choose what you
          <br />

          <em>
            want to build.
          </em>
        </h1>

        <p className="hero-copy">
          Your cloud development environment,
          built for every stack.

          <br />

          Pick a framework and start shaping
          what comes next.
        </p>

      </section>

      {/* ==================================================
          FRAMEWORK CAROUSEL
      ================================================== */}

      <section
        className="carousel-section"
        id="projects"
        aria-label="Choose a framework"
      >

        {/* Previous Button */}

        <button
          className="carousel-arrow arrow-left"
          onClick={() => move(-1)}
          aria-label="Previous framework"
        >
          ←
        </button>

        {/* Carousel Track */}

        <div
          className="carousel-track"

          onPointerDown={(event) => {
            dragStart.current = event.clientX;
          }}

          onPointerUp={(event) => {

            if (
              dragStart.current !== null &&
              Math.abs(
                event.clientX - dragStart.current
              ) > 40
            ) {

              move(
                event.clientX < dragStart.current
                  ? 1
                  : -1
              );

            }

            dragStart.current = null;
          }}
        >

          {[-1, 0, 1].map((offset) => {

            const card = getCard(offset);

            const positionClass =
              offset === 0
                ? "active"
                : offset < 0
                  ? "left"
                  : "right";

            const cardNumber =
              ((activeIndex +
                offset +
                frameworks.length) %
                frameworks.length) + 1;

            return (

              <article
                className={`
                  framework-card
                  ${positionClass}
                  ${card.tone}
                `}
                key={`${card.name}-${offset}`}
              >

                {/* Card Top */}

                <div className="card-top">

                  <span className="framework-mark">
                    {card.mark}
                  </span>

                  <span className="card-index">
                    {String(cardNumber).padStart(
                      2,
                      "0"
                    )}

                    {" / 06"}
                  </span>

                </div>

                {/* Card Content */}

                <div className="card-content flex flex-col items-start">

                  <span className="framework-type">
                    {card.type}
                  </span>

                  <h2>
                    {card.name}
                  </h2>

                  <p>
                    {card.description}
                  </p>

                  {/* Active Card Button */}

                  {offset === 0 && (

                    <Link
                      className="create-button"
                      to="/create"
                      state={{ projectType: card.name === "Next.js" ? "next" : card.name === "Node.js" ? "node" : card.name === "Spring Boot" ? "spring" : card.name.toLowerCase() }}
                    >
                      {card.command}

                      <span>
                        →
                      </span>
                    </Link>

                  )}

                </div>

                {/* Card Glow */}

                <div className="card-glow" />

              </article>
            );
          })}

        </div>

        {/* Next Button */}

        <button
          className="carousel-arrow arrow-right"
          onClick={() => move(1)}
          aria-label="Next framework"
        >
          →
        </button>

      </section>

      {/* ==================================================
          CAROUSEL META
      ================================================== */}

      <div className="carousel-meta">

        <span>
          DRAG TO EXPLORE
        </span>

        <div className="progress">

          <span
            style={{
              width: `${((activeIndex + 1) /
                  frameworks.length) *
                100
                }%`,
            }}
          />

        </div>

        <span>

          {String(activeIndex + 1).padStart(
            2,
            "0"
          )}

          <b>
            {" / 06"}
          </b>

        </span>

      </div>

      {/* ==================================================
          PROJECT STACK SECTION
      ================================================== */}

      <section
        className="stack-section"
        id="templates"
      >

        {/* Section Heading */}

        <div className="section-heading">

          <div>

            <span className="mini-label">
              STARTING POINTS
            </span>

            <h3>
              Build from a stack you know.
            </h3>

          </div>

          <a href="#templates">

            View all templates

            <span>
              ↗
            </span>

          </a>

        </div>

        {/* Project Grid */}

        <div className="project-grid">

          {projectTypes.map(
            ({
              mark,
              name,
              description,
              framework,
            }) => (

              <button
                className={`
                  project-tile
                  ${framework === active.name
                    ? "selected"
                    : ""
                  }
                `}
                key={name}
                onClick={() => framework && selectFramework(framework)}
              >

                {/* Icon */}

                <span className="tile-mark">
                  {mark}
                </span>

                {/* Text */}

                <span>

                  <strong>
                    {name}
                  </strong>

                  <small>
                    {description}
                  </small>

                </span>

                {/* Arrow */}

                <span className="tile-arrow">
                  ↗
                </span>

              </button>

            )
          )}

        </div>

      </section>

      {/* ==================================================
          DOCUMENTATION
      ================================================== */}

      <section id="docs" className="docs-section">
        <div className="docs-content">
          <p className="docs-eyebrow">DOCUMENTATION</p>
          <h2>Build and collaborate in CodeForge</h2>
          <p className="docs-intro">
            Create projects, edit files, and work with teammates from one workspace.
          </p>

          <div className="docs-grid">
            <article className="docs-card">
              <h3>Create a project</h3>
              <p>
                Choose a project name and template. CodeForge provisions the project
                and opens it in the editor when it is ready.
              </p>
            </article>

            <article className="docs-card">
              <h3>Work in the editor</h3>
              <p>
                Browse the project files, open a file to edit it, and use the terminal
                to run commands. Save your changes as you work.
              </p>
            </article>

            <article className="docs-card">
              <h3>Invite collaborators</h3>
              <p>
                From My Projects, open Manage collaborators and add the email address
                of someone with a CodeForge account. Project owners can also remove
                collaborators from that list.
              </p>
            </article>

            <article className="docs-card">
              <h3>Share and manage projects</h3>
              <p>
                Projects shared with you appear under Shared with Me. Project owners
                can download a project as a ZIP or delete it from My Projects.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* ==================================================
          FOOTER
      ================================================== */}

      <footer>

        <span>
          CODEFORGE / CLOUD IDE
        </span>

        <span>
          BUILD. CODE. DEPLOY.
        </span>

        <span>
          © 2026 CODEFORGE
        </span>

      </footer>

    </main>
  );
}

export default LandingPage;