/**
 * Generate a color palette from a text description using Claude.
 * Reads API key from VITE_ANTHROPIC_API_KEY env var.
 */
export async function generatePaletteFromText(
  prompt: string
): Promise<[number, number, number][] | null> {
  const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error("No VITE_ANTHROPIC_API_KEY found in .env");
    return null;
  }

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 256,
        messages: [
          {
            role: "user",
            content: `Generate exactly 7 colors as a palette for: "${prompt}"

Reply with ONLY a JSON array of 7 hex color strings, nothing else. Example: ["#ff6b35","#004e89","#1a936f","#f6ae2d","#2d1e2f","#c1666b","#e8d7c3"]`,
          },
        ],
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      console.error("Claude API error:", err);
      return null;
    }

    const data = await response.json();
    const text = data.content?.[0]?.text?.trim();
    if (!text) return null;

    // Parse the JSON array of hex strings
    const match = text.match(/\[.*\]/s);
    if (!match) return null;

    const hexColors: string[] = JSON.parse(match[0]);
    return hexColors.map(hexToRgbNorm);
  } catch (e) {
    console.error("Failed to generate palette:", e);
    return null;
  }
}

function hexToRgbNorm(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.substring(0, 2), 16) / 255,
    parseInt(h.substring(2, 4), 16) / 255,
    parseInt(h.substring(4, 6), 16) / 255,
  ];
}

export function hasApiKey(): boolean {
  return !!import.meta.env.VITE_ANTHROPIC_API_KEY;
}
