alter table public.project_review_comments
    add column anchor_x double precision,
    add column anchor_z double precision,
    add constraint project_review_comments_anchor_valid check (
        (anchor_x is null and anchor_z is null) or
        (floor_id is not null and anchor_x is not null and anchor_z is not null
          and anchor_x between -10000 and 10000 and anchor_z between -10000 and 10000)
    );
