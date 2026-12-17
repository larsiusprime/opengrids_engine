"""OAK Shield: comparable-sales grids for an appeal hearing, on the opengrids engine."""

from importlib.metadata import PackageNotFoundError, version

# One version, pyproject.toml's: a release is tagged v<it>.
try:
    __version__ = version("oakshield")
except PackageNotFoundError:  # running from a checkout that isn't installed
    __version__ = "0.0.0+unknown"
