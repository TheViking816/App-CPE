-- Open both 2026 rankings without changing session checks, grants or scoring.
do $migration$
declare
  fn regprocedure := 'private.cpe_2026_rank(text)'::regprocedure;
  original text := pg_get_functiondef(fn);
  embargo constant text := $gate$or (now()<timestamptz '2027-01-01 00:00 Europe/Madrid' and viewer.chapa is distinct from '72683')$gate$;
begin
  if position('viewer.id is null' in original) = 0 or position('s.is_support' in original) = 0
     or position('private.cpe_peak_batches' in original) = 0 then
    raise exception 'Unexpected Recap function. Review before changing.';
  end if;
  if position(embargo in original) > 0 then
    execute replace(original, embargo, '');
  end if;
  if position('2027-01-01' in pg_get_functiondef(fn)) > 0
     or position('viewer.chapa' in pg_get_functiondef(fn)) > 0 then
    raise exception 'Unexpected Recap access condition';
  end if;
end
$migration$;
