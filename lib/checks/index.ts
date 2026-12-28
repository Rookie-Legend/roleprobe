import type { Check } from "@/lib/scanner/types";
import { algNone } from "./alg-none";
import { bfla } from "./bfla";
import { bola } from "./bola";
import { missingToken } from "./missing-token";
import { tamperedToken } from "./tampered-token";

export const checks: Check[] = [missingToken, tamperedToken, algNone, bola, bfla];
