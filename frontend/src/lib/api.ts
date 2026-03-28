import { treaty } from "@elysiajs/eden";
import type { App } from "../../../src/app";

export const api = treaty<App>("localhost:3000", {
  headers() {
    const key = localStorage.getItem("api_key") ?? "";
    return key ? { "x-api-key": key } : {};
  },
});
