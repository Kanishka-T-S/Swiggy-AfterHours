"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BadgeCheck,
  Camera,
  CameraOff,
  QrCode,
  ShieldCheck,
} from "lucide-react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  StatusBadge,
} from "@/components/ui";
import { VendorShell } from "@/components/vendor/vendor-shell";
import { VendorProtectedRoute } from "@/features/vendor-auth/vendor-protected-route";
import { useVendorAuth } from "@/hooks/use-vendor-auth";
import { ApiError } from "@/lib/api-client";
import { vendorService } from "@/services/vendor-service";
import type { CollectionVerifyResponse, Meal } from "@/types/api";

interface BarcodeDetectorResult {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect(source: HTMLVideoElement): Promise<BarcodeDetectorResult[]>;
}

interface WindowWithBarcodeDetector extends Window {
  BarcodeDetector?: new (opts: {
    formats: string[];
  }) => BarcodeDetectorInstance;
}

export function QrScannerContent() {
  const { vendor, accessToken } = useVendorAuth();

  const [manualToken, setManualToken] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifiedResult, setVerifiedResult] =
    useState<CollectionVerifyResponse | null>(null);
  const [meals, setMeals] = useState<Meal[]>([]);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (!vendor) return;
    void vendorService
      .listMyMeals(vendor.id)
      .then(setMeals)
      .catch(() => {});
  }, [vendor]);

  const stopCamera = useCallback(() => {
    if (scanIntervalRef.current !== null) {
      window.clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!cameraActive || !videoRef.current || !streamRef.current) return;
    const videoEl = videoRef.current;
    videoEl.srcObject = streamRef.current;
    void videoEl.play().catch(() => {
      setCameraError(
        "Unable to start camera preview. Use manual token entry."
      );
      stopCamera();
    });
  }, [cameraActive, stopCamera]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const submitToken = useCallback(
    async (rawToken: string) => {
      const cleaned = rawToken.trim();
      if (!accessToken || verifyingRef.current) return;
      if (cleaned.length < 16) {
        setVerifyError("QR collection token appears invalid or too short.");
        return;
      }

      verifyingRef.current = true;
      setVerifying(true);
      setVerifyError(null);
      setVerifiedResult(null);

      try {
        const res = await vendorService.verifyCollectionToken(
          cleaned,
          accessToken
        );
        setVerifiedResult(res);
        setManualToken("");
      } catch (err) {
        setVerifyError(
          err instanceof ApiError
            ? err.detail
            : "QR verification failed. Please try again."
        );
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [accessToken]
  );

  async function startCamera() {
    if (cameraActive) return;
    setCameraError(null);
    const w = window as WindowWithBarcodeDetector;
    if (
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setCameraError(
        "Camera access is unavailable in this browser. Use manual token entry."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraActive(true);

      if (typeof w.BarcodeDetector === "function") {
        const detector = new w.BarcodeDetector({ formats: ["qr_code"] });
        scanIntervalRef.current = window.setInterval(() => {
          if (
            !videoRef.current ||
            verifyingRef.current ||
            videoRef.current.readyState < 2
          ) {
            return;
          }
          void detector
            .detect(videoRef.current)
            .then((codes) => {
              const found = codes.find((c) => c.rawValue)?.rawValue;
              if (found) {
                stopCamera();
                void submitToken(found);
              }
            })
            .catch(() => {});
        }, 500);
      } else {
        setCameraError(
          "Live QR auto-detection is not supported in this browser; enter the token manually below."
        );
      }
    } catch {
      setCameraError(
        "Camera permission denied or no camera found. Use manual token entry."
      );
    }
  }

  function handleManualSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submitToken(manualToken);
  }

  const verifiedMealName = verifiedResult
    ? meals.find((m) => m.id === verifiedResult.meal_id)?.name ??
      `Meal #${verifiedResult.meal_id}`
    : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-brand" />
            Verify Student Pickup QR
          </CardTitle>
          <CardDescription>
            Scan with camera or paste the student&apos;s single-use QR token.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-stone-800">
                Camera Scanner
              </span>
              {cameraActive ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={stopCamera}
                  leftIcon={<CameraOff className="h-4 w-4" />}
                >
                  Stop Camera
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void startCamera()}
                  leftIcon={<Camera className="h-4 w-4" />}
                >
                  Start Camera
                </Button>
              )}
            </div>

            {cameraActive && (
              <div className="overflow-hidden rounded-2xl border border-border bg-black">
                <video
                  ref={videoRef}
                  className="w-full max-h-64 object-cover"
                  playsInline
                  muted
                />
              </div>
            )}

            {cameraError && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                {cameraError}
              </p>
            )}
          </div>

          <form
            onSubmit={handleManualSubmit}
            className="space-y-3 pt-3 border-t border-border"
          >
            <Input
              label="Manual QR Token Entry"
              placeholder="Paste student pickup token..."
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              required
            />
            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={verifying}
              className="w-full"
            >
              Verify &amp; Collect Meal
            </Button>
          </form>

          <p className="text-[11px] text-stone-500 inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Enforces vendor ownership, expiry, and single-use locking on the
            backend.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Verification Result</CardTitle>
          <CardDescription>
            Live confirmation from Campus Food Wallet backend
          </CardDescription>
        </CardHeader>
        <CardContent>
          {verifyError && (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50 p-4 flex items-start gap-3 text-sm text-red-800"
            >
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Verification Rejected</p>
                <p className="text-xs mt-1">{verifyError}</p>
              </div>
            </div>
          )}

          {verifiedResult && (
            <div
              role="status"
              className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 space-y-3 text-sm text-emerald-950"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-bold text-emerald-800">
                  <BadgeCheck className="h-5 w-5 text-emerald-600" />
                  Meal Collected Successfully
                </span>
                <StatusBadge status={verifiedResult.status} />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-emerald-200/70">
                <div>
                  <p className="text-emerald-700">Meal</p>
                  <p className="font-semibold">{verifiedMealName}</p>
                </div>
                <div>
                  <p className="text-emerald-700">Schedule ID</p>
                  <p className="font-semibold">
                    #{verifiedResult.meal_schedule_id}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-emerald-700">Collected At</p>
                  <p className="font-semibold">
                    {new Date(verifiedResult.collected_at).toLocaleString()}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-emerald-200/70">
                <Link href="/vendor/collections">
                  <Button variant="outline" size="sm">
                    View Collection History
                  </Button>
                </Link>
                <Link href="/vendor/demand">
                  <Button variant="outline" size="sm">
                    View Kitchen Demand
                  </Button>
                </Link>
              </div>
            </div>
          )}

          {!verifyError && !verifiedResult && (
            <div className="py-10 text-center text-stone-500 space-y-2">
              <QrCode className="h-10 w-10 mx-auto text-stone-300" />
              <p className="text-sm font-medium text-stone-700">
                Ready to verify pickup
              </p>
              <p className="text-xs">
                Scan a student QR code or submit a token to mark the meal
                collected.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function VendorQrScanPage() {
  return (
    <VendorProtectedRoute>
      <VendorShell pageTitle="QR Pickup Scanner">
        <QrScannerContent />
      </VendorShell>
    </VendorProtectedRoute>
  );
}
