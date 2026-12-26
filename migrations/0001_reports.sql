-- 오류 제보. body에는 서버가 한 번 더 가린 내용만 들어간다. IP는 저장하지 않는다.
CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL, -- 유닉스 시각(초)
  sig TEXT NOT NULL,           -- 같은 오류끼리 묶는 값
  build TEXT NOT NULL,
  body TEXT NOT NULL
);
CREATE INDEX reports_created_at ON reports (created_at);
CREATE INDEX reports_sig ON reports (sig);
