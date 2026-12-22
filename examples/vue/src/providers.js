// The providers this example offers. Every OAuth one that needs no registration, and the
// paste-a-key ones that accept requests from web pages. Add poe({ clientId }) or
// huggingface({ clientId }) once you have registered this page's address with them.
import { otari, openrouter } from "connect-llm-provider";
import { nanogpt, pollinations } from "connect-llm-provider/more-providers";
import { openai, anthropic, gemini, xai } from "connect-llm-provider/key-providers";

export const providers = [
  otari({ limit: "1", expiration: "1-day" }),
  openrouter({ limit: "1", expiration: "1-day" }),
  nanogpt(),
  pollinations({ limit: "1", expiration: "1-day" }),
  openai(),
  anthropic(),
  gemini(),
  xai(),
];
