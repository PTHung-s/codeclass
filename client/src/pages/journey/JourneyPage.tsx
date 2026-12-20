import { useNavigate, useParams } from "react-router-dom";
import { useAuthContext } from "../../contexts/AuthContext";
import { isStaff } from "../../lib/roles";
import StudentJourneyView from "./StudentJourneyView";
import TeacherJourneyOverview from "./TeacherJourneyOverview";

export default function JourneyPage() {
  const { user } = useAuthContext();
  const { studentId } = useParams<{ studentId?: string }>();
  const navigate = useNavigate();
  const staff = isStaff(user?.role);

  if (studentId) {
    return (
      <StudentJourneyView
        studentId={studentId}
        viewingAsTeacher={staff && studentId !== user?.id}
        onBackToCohort={staff ? () => navigate("/journey") : undefined}
      />
    );
  }

  if (staff) {
    return <TeacherJourneyOverview />;
  }

  return <StudentJourneyView />;
}
