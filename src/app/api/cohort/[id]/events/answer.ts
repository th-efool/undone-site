import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { StudyRoomError } from '@/src/modules/studyroom/shared/studyroom/contracts';

type Asked = { userId: string; refused?: undefined } | { userId?: undefined; refused: Response };
export async function mayAsk(): Promise<Asked> {
  const user = await getUser();
  return user?.id ? { userId: user.id } : { refused: NextResponse.json({ error: 'Sign in first.' }, { status: 401 }) };
}

export function failed(error: unknown) {
  if (error instanceof StudyRoomError) return NextResponse.json(error.toJSON(), { status: error.status });
  console.error('[events] failed', error);
  return NextResponse.json({ error: 'That didn’t work. Try again.' }, { status: 500 });
}
