const tailwindConfig = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        primary: "#6366f1",
        "primary-dark": "#4f46e5",
        "primary-darker": "#4338ca",
        secondary: "#e5e7eb",
        surface: "#f1f5f9",
        accent: "#10b981",
        "dark-bg": "#0f172a",
        "light-bg": "#1e293b",
        "dark-body": "#1a1a2e",
        "dark-input": "#2a2a3e",
      },
      fontFamily: {
        inter: ["var(--font-inter)", "Inter", "sans-serif"],
        "space-grotesk": ["var(--font-space-grotesk)", "Space Grotesk", "sans-serif"],
      },
      boxShadow: {
        card: "0 10px 30px -15px rgb(15 23 42 / 0.22)",
      },
      keyframes: {
        fadeInUp: {
          "0%": { opacity: "0", transform: "translateY(20px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        slideIn: {
          "0%": { opacity: "0", transform: "translateX(-100%)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
      },
      animation: {
        "fade-in-up": "fadeInUp 0.8s ease-out forwards",
        "slide-in": "slideIn 0.4s ease-out",
      },
    },
  },
  plugins: [],
};

export default tailwindConfig;
