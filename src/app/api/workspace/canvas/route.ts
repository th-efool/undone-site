import { NextResponse } from 'next/server';

/**
 * Retired legacy canvas mirror. Canvas scenes live in the browser's IndexedDB workspace and
 * sync to the user's GitHub repository; the MongoDB copy is no longer written (U12).
 */
export async function POST() {
  return NextResponse.json(
    { error: 'gone', message: 'Canvas scenes are stored locally and synced through GitHub.' },
    { status: 410 },
  );
}
