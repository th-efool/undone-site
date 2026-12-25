/** @vitest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import LeaveRoomDialog from '../room/components/LeaveRoomDialog';

describe('LeaveRoomDialog (Phase 5)', () => {
  it('renders correctly and dispatches onStay and onLeave', () => {
    const handleStay = vi.fn();
    const handleLeave = vi.fn();

    render(
      <LeaveRoomDialog
        open={true}
        onStay={handleStay}
        onLeave={handleLeave}
      />
    );

    expect(screen.getByText('Leave this room?')).toBeTruthy();

    const leaveBtn = screen.getByRole('button', { name: 'Leave room' });
    fireEvent.click(leaveBtn);
    expect(handleLeave).toHaveBeenCalledTimes(1);

    const stayBtn = screen.getByRole('button', { name: 'Stay' });
    fireEvent.click(stayBtn);
    expect(handleStay).toHaveBeenCalledTimes(1);
  });
});
