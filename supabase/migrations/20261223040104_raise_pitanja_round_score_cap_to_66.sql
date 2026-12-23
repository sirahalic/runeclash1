ALTER TABLE public.match_round_player_scores DROP CONSTRAINT match_round_player_scores_score_check;
ALTER TABLE public.match_round_player_scores ADD CONSTRAINT match_round_player_scores_score_check CHECK (score >= 0 AND score <= 66);
