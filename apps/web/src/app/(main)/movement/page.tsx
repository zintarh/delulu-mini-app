"use client";

import { MainPage } from "@/components/main-app-header";
import { MovementBoard } from "@/components/movement/board";

export default function MovementPage() {
  return (
    <MainPage className="bg-wash min-h-full">
      <div className="mx-auto w-full max-w-3xl px-4 py-5 lg:px-0 lg:pt-8">
        <MovementBoard />
      </div>
    </MainPage>
  );
}
