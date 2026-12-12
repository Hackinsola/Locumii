import PageContainer from '@/components/layout/PageContainer';
import NearbyScreen from '@/features/booking/NearbyScreen';

// Hospital "Nearby" tab: available professionals near the facility. Uses example
// profiles until the nearby search and availability data exist.
function Nearby() {
  return (
    <PageContainer className="max-w-xl">
      <NearbyScreen
        requestPath={(id) => `/facility/nearby/${id}`}
        postShiftPath="/facility/post-shift"
      />
    </PageContainer>
  );
}

export default Nearby;
