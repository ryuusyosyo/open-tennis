import type { GameFormat, MatchScore } from '../types/tournament';

export interface ScorePickerModalProps {
  open: boolean;
  title: string;
  teamALabel: string;
  teamBLabel: string;
  gameFormat: GameFormat;
  initialScore?: MatchScore;
  allowWalkover?: boolean;
  allowDraw?: boolean;
  onSave: (score: MatchScore) => void;
  onClear?: () => void;
  onClose: () => void;
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}
