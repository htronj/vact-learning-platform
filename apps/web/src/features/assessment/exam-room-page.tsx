import { Link, useOutletContext, useParams } from 'react-router';
import type { AppOutletContext } from '../../layouts/app-layout';
import { EmptyPage, isDemo } from '../workspace/workspace';
import { ExamRoomShell } from './exam-room-shell';
import { sampleExamAttempt } from './sample-exam';

const sampleAttemptIds = new Set(['sample', '3']);

/**
 * Route target for /exam/:id (T033.1). Renders the V-ACT Focus Mode exam room
 * shell with the sample attempt until the T032.6 attempt snapshot API arrives.
 */
export function ExamRoomPage({ demo = isDemo }: { demo?: boolean }) {
  const { id } = useParams();
  const outlet = useOutletContext<AppOutletContext | undefined>();
  const canOpenSample =
    id === 'sample' || (demo && id !== undefined && sampleAttemptIds.has(id));

  if (!canOpenSample) {
    return (
      <EmptyPage title="Không tìm thấy lượt làm bài">
        <p>
          Phiên làm bài không tồn tại hoặc chưa có dữ liệu từ máy chủ. Bạn có
          thể mở đề mẫu để kiểm tra giao diện phòng thi.
        </p>
        <div className="row wrap">
          <Link className="button primary" to="/exam/sample">
            Mở đề mẫu V-ACT
          </Link>
          <Link className="button" to="/exam">
            Về sảnh luyện đề
          </Link>
        </div>
      </EmptyPage>
    );
  }

  return (
    <ExamRoomShell
      attempt={sampleExamAttempt}
      dark={outlet?.dark ?? false}
      onToggleTheme={outlet?.toggleTheme}
    />
  );
}
