import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { tr } from '../i18n';

export interface LeftWidgetData {
  // null amounts mean "show a message instead" (PIN set, or the app has not been opened yet)
  message: string | null;
  month: string;
  left: string;
  leftNegative: boolean;
  detail: string;
}

export function LeftWidget({ data }: { data: LeftWidgetData }) {
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{ height: 'match_parent', width: 'match_parent', backgroundColor: '#ffffff', borderRadius: 20, padding: 14, justifyContent: 'center' }}
    >
      <TextWidget text={data.message ? tr('Kanakku') : tr('Left in {month}', { month: data.month })} style={{ fontSize: 13, color: '#6b7280' }} />
      <TextWidget
        text={data.message ?? data.left}
        style={{ fontSize: data.message ? 15 : 28, fontWeight: '700', color: data.message ? '#1a1d29' : data.leftNegative ? '#b91c1c' : '#15803d' }}
      />
      {data.message ? null : <TextWidget text={data.detail} style={{ fontSize: 12, color: '#6b7280' }} />}
    </FlexWidget>
  );
}
