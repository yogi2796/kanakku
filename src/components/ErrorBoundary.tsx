import React from 'react';
import { recordCrash } from '../crash';
import FatalScreen from '../screens/FatalScreen';

interface State { error: Error | null }

// Catches an error while a screen is drawing, so you see a way out instead of a blank screen.
export default class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error): void {
    recordCrash(error);
  }

  render() {
    if (this.state.error) {
      return (
        <FatalScreen
          title="Something went wrong"
          reassurance="Your entries are stored safely on this phone. You can try again, or share a copy of your data first to be safe."
          error={this.state.error}
          onRetry={() => this.setState({ error: null })}
        />
      );
    }
    return this.props.children;
  }
}
