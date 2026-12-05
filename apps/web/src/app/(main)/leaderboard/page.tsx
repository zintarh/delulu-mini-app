"use client";

import { MainPage } from "@/components/main-app-header";
import { MovementBoard } from "@/components/movement/board";

/**
 * Trophy tab: G$ Movement Week only. No This week / 2 weeks, no season points.
 */
export default function LeaderboardPage() {
  return (
    <MainPage className="bg-wash min-h-full">
      <div className="mx-auto w-full max-w-3xl px-4 py-5 lg:px-0 lg:pt-8">
        <MovementBoard />
      </div>
    </MainPage>
  );
}
