# rails

The `Rail` contract the simulators implement: `submit` is idempotent per payment and returns submitted or refused; `subscribe` delivers `RailEvent`s. Simulators pass one shared contract suite. Reason codes live in `contract/rails/`; stored and transmitted codes never change.
